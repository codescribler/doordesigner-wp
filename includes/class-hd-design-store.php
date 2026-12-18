<?php
/**
 * The one place a design is written: every designer saves through here, whatever its screens look
 * like. A route reads the request with these helpers, then calls create() for a new record,
 * change_design() when the door on screen changed, or claim() when a save becomes a lead. The
 * store keeps the record (wp_hd_enquiries, shown in Door Enquiries), its picture, the reload token,
 * the honeypot flag, the A/B arm and where the visitor came from. The route keeps what is its own:
 * its checks, its emails and its hook. See README "Saving, and adding a new designer".
 *
 * Two ways of saving use it (a new designer picks one):
 *   - save first, price later (HD_DD_Save: /save, then /save/{token}/quote or /callback)
 *   - the email is the lead, then My designs (HD_DD_D4: d4/lead, d4/door, ...)
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_Design_Store {

	const SAVE_LIMIT  = 20;   // stored requests per IP …
	const SAVE_WINDOW = 3600; // … per hour, shared by every save route. Each one sends emails and stores a picture.

	/** @var HD_DD_Repository */
	private $repository;

	/** @var HD_DD_Enquiry Design resolving, payload, picture and reload-link helpers. */
	private $enquiry;

	public function __construct( HD_DD_Repository $repository, HD_DD_Enquiry $enquiry ) {
		$this->repository = $repository;
		$this->enquiry    = $enquiry;
	}

	// -------------------------------------------------------------------
	// Reading the request
	// -------------------------------------------------------------------
	public function params( WP_REST_Request $request ) {
		$p = $request->get_json_params();
		return is_array( $p ) ? $p : (array) $request->get_params();
	}

	public function text( array $p, $key ) {
		return ( isset( $p[ $key ] ) && is_scalar( $p[ $key ] ) ) ? (string) $p[ $key ] : '';
	}

	/** The request's email address, cleaned; or the "valid email" error. */
	public function email_from( array $p ) {
		$email = sanitize_email( trim( wp_unslash( $this->text( $p, 'email' ) ) ) );
		return is_email( $email ) ? $email : $this->invalid( array( 'email' => __( 'Please enter a valid email address.', 'hd-door-designer' ) ) );
	}

	/** The request's design in the catalogue's exact words; or the "no design" error. */
	public function design_from( array $p ) {
		$design = $this->enquiry->resolve_design( ( isset( $p['design'] ) && is_array( $p['design'] ) ) ? $p['design'] : array() );
		return empty( $design ) ? $this->no_design() : $design;
	}

	/** A filled hidden field is usually autofill on a real customer: such a record is kept, and flagged. */
	public function flagged( array $p ) {
		return ! empty( $p['hd_hp'] );
	}

	/** The design's own name ("Ketu in Sage"), at most 80 characters. */
	public function design_name( array $design ) {
		$name = HD_DD_Enquiry::default_design_name( $design );
		return function_exists( 'mb_substr' ) ? mb_substr( $name, 0, 80 ) : substr( $name, 0, 80 );
	}

	// -------------------------------------------------------------------
	// The replies every save route shares
	// -------------------------------------------------------------------
	public function invalid( array $fields ) {
		return new WP_Error( 'hd_dd_validation', __( 'Please check the highlighted fields.', 'hd-door-designer' ), array( 'status' => 422, 'fields' => $fields ) );
	}

	public function no_design() {
		return new WP_Error( 'hd_dd_no_design', __( 'No door design was received. Please start again.', 'hd-door-designer' ), array( 'status' => 422 ) );
	}

	/** A new design could not be stored. */
	public function save_failed() {
		return new WP_Error( 'hd_dd_save_failed', __( 'Sorry, we could not save your design. Please try again.', 'hd-door-designer' ), array( 'status' => 500 ) );
	}

	/** A stored design could not be changed. */
	public function write_failed() {
		return new WP_Error( 'hd_dd_save_failed', __( 'Sorry, we could not save that. Please try again.', 'hd-door-designer' ), array( 'status' => 500 ) );
	}

	public function not_found() {
		return new WP_Error( 'hd_dd_design_not_found', __( 'That saved design could not be found.', 'hd-door-designer' ), array( 'status' => 404 ) );
	}

	public function already_enquiry() {
		return new WP_Error( 'hd_dd_already_enquiry', __( 'That design has already been sent to us.', 'hd-door-designer' ), array( 'status' => 409 ) );
	}

	public function rate_limited( $message = null ) {
		$message = null === $message ? __( 'Too many saves from this connection. Please try again later.', 'hd-door-designer' ) : $message;
		return new WP_Error( 'hd_dd_rate_limited', $message, array( 'status' => 429 ) );
	}

	// -------------------------------------------------------------------
	// The hourly limit, shared by /save, the call back, d4/lead and d4/door
	// -------------------------------------------------------------------
	/** True (and counted) while this IP is within SAVE_LIMIT stored requests this fixed hour window. */
	public function within_limit() {
		$key = 'hd_dd_save_' . md5( (string) $this->enquiry->client_ip() );
		$hit = get_transient( $key );
		$now = time();
		if ( ! is_array( $hit ) || ! isset( $hit['n'], $hit['until'] ) || $hit['until'] <= $now ) {
			$hit = array( 'n' => 0, 'until' => $now + self::SAVE_WINDOW );
		}
		if ( $hit['n'] >= self::SAVE_LIMIT ) {
			return false;
		}
		$hit['n']++;
		set_transient( $key, $hit, max( 1, $hit['until'] - $now ) );
		return true;
	}

	// -------------------------------------------------------------------
	// Writing
	// -------------------------------------------------------------------
	/**
	 * Store a new design and its picture, and build its payload.
	 *
	 * @param array $row {email, design, design_name, kind, flow, flagged, customer?: {name, telephone, postcode}}.
	 * @param array $p   The request: image, experiment and arrival are read from it.
	 * @param array $o   Payload options, in payload order: kind_on_payload, flow_on_payload (bools),
	 *                   before_image (array), image_always (bool: '' when there is no picture),
	 *                   before_experiment (array), found_via (bool), failed (WP_Error to return).
	 * @return array{id:int,reference:string,token:string,payload:array,image:array|null}|WP_Error
	 */
	public function create( array $row, array $p, array $o = array() ) {
		$o        = $o + array( 'kind_on_payload' => false, 'flow_on_payload' => false, 'before_image' => array(), 'image_always' => false, 'before_experiment' => array(), 'found_via' => false, 'failed' => null );
		$customer = ( isset( $row['customer'] ) ? $row['customer'] : array() ) + array( 'name' => '', 'telephone' => '', 'postcode' => '' );
		$flagged  = ! empty( $row['flagged'] );
		$saved    = $this->repository->insert(
			array(
				'name'        => $customer['name'],
				'email'       => $row['email'],
				'telephone'   => $customer['telephone'],
				'postcode'    => $customer['postcode'],
				'design_name' => $row['design_name'],
				'design'      => $row['design'],
				'status'      => $flagged ? 'flagged' : 'new',
				'payload'     => array(), // filled below once there is a reference.
				'source_ip'   => $this->enquiry->client_ip(),
				'kind'        => $row['kind'],
				'flow'        => $row['flow'],
			)
		);
		if ( is_wp_error( $saved ) ) {
			return $o['failed'] ? $o['failed'] : $this->save_failed();
		}

		// What the door actually looks like, beside the spec, so the record and email carry it.
		$image   = $this->picture( $saved['reference'], $p );
		$payload = $this->enquiry->build_payload( $saved['reference'], array( 'name' => $customer['name'], 'telephone' => $customer['telephone'], 'email' => $row['email'], 'postcode' => $customer['postcode'] ), $row['design'], $row['design_name'] );
		if ( $o['kind_on_payload'] ) {
			$payload['kind'] = $row['kind'];
		}
		if ( $o['flow_on_payload'] ) {
			$payload['flow'] = $row['flow'];
		}
		$payload = array_merge( $payload, $o['before_image'] );
		if ( $image || $o['image_always'] ) {
			$payload['image'] = $image ? $image['url'] : '';
		}
		if ( $flagged ) {
			$payload['flags'] = array( 'honeypot' );
		}
		$payload = array_merge( $payload, $o['before_experiment'] );
		// A/B attribution {experimentId, visitorId, arm}: kept on the record, so a later lead
		// converts for the arm they were in today (HD_DD_Experiments::on_enquiry).
		$experiment = ( isset( $p['experiment'] ) && class_exists( 'HD_DD_Experiments' ) ) ? HD_DD_Experiments::sanitize_ref( $p['experiment'] ) : null;
		if ( $experiment ) {
			$payload['experiment'] = $experiment;
		}
		if ( $o['found_via'] ) {
			$payload = HD_DD_Found_Via::add_to( $payload, $p );
		}
		$this->repository->update_payload( $saved['id'], $payload );

		return $saved + array( 'payload' => $payload, 'image' => $image );
	}

	/** The request's picture stored under the reference, or null when it sent none (or a bad one). */
	public function picture( $reference, array $p ) {
		return $this->enquiry->store_design_image( $reference, $this->text( $p, 'image' ) );
	}

	/** A stored row's payload, decoded (an empty array when it is unreadable). */
	public function payload_of( $row ) {
		$payload = json_decode( (string) $row->payload, true );
		return is_array( $payload ) ? $payload : array();
	}

	/**
	 * The door on screen changed: write the new design to the row (only while it is $only_kind).
	 *
	 * @param array $o picture (bool, default true: store the request's picture first),
	 *                 name (string: keep this name instead of naming the design afresh),
	 *                 extras (callable(array $payload): array, for the designer's own keys).
	 * @return array{payload:array,name:string}|WP_Error
	 */
	public function change_design( $row, array $design, array $p, $only_kind, array $o = array() ) {
		$o       = $o + array( 'picture' => true, 'name' => null, 'extras' => null );
		$name    = null === $o['name'] ? $this->design_name( $design ) : (string) $o['name'];
		$payload = $this->payload_of( $row );
		$payload['design']     = $design;
		$payload['designName'] = $name;
		$image = $o['picture'] ? $this->picture( $row->reference, $p ) : null;
		if ( $image ) {
			$payload['image'] = $image['url'];
		}
		if ( $o['extras'] ) {
			$payload = call_user_func( $o['extras'], $payload );
		}
		if ( false === $this->repository->update_row( $row->id, array( 'design' => $design, 'design_name' => $name, 'payload' => $payload ), $only_kind ) ) {
			return $this->write_failed();
		}
		return array( 'payload' => $payload, 'name' => $name );
	}

	/** Write a payload back to the row, only while it is $only_kind. False on a database error. */
	public function write_payload( $row, array $payload, $only_kind ) {
		return false !== $this->repository->update_row( $row->id, array( 'payload' => $payload ), $only_kind );
	}

	/**
	 * Turn a save into a lead ('enquiry' or 'callback') atomically: of two requests exactly one wins.
	 *
	 * @param array $customer {name, telephone, postcode} for the payload (the email is the row's).
	 * @param array $columns  The row's customer columns to write.
	 * @return array{claimed:int,payload:array}|false False on a database error; claimed 0 when someone else got there first.
	 */
	public function claim( $row, $kind, array $customer, array $columns ) {
		$payload = $this->payload_of( $row );
		$payload['kind']        = $kind;
		$payload['submittedAt'] = gmdate( 'c' );
		$payload                = $this->with_flow( $payload, $row );
		$payload['customer']    = array( 'name' => $customer['name'], 'telephone' => $customer['telephone'], 'email' => (string) $row->customer_email, 'postcode' => $customer['postcode'] );
		$columns = $columns + array( 'payload' => $payload );
		$claimed = 'enquiry' === $kind ? $this->repository->claim_as_enquiry( $row->id, $columns ) : $this->repository->claim_as_kind( $row->id, $kind, $columns );
		return false === $claimed ? false : array( 'claimed' => (int) $claimed, 'payload' => $payload );
	}

	/**
	 * Flows whose business email needs to know the flow (Designer 3 and 4 repeat the Frame Design
	 * label): those rows say so on the payload. Filter hd_dd_flow_on_payload to add a designer.
	 */
	public function with_flow( array $payload, $row ) {
		$flows = (array) apply_filters( 'hd_dd_flow_on_payload', array( 'designer3', 'designer4' ) );
		if ( isset( $row->flow ) && in_array( $row->flow, $flows, true ) ) {
			$payload['flow'] = $row->flow;
		}
		return $payload;
	}

	/** The stored preview PNG for a reference, as a mail attachment list. */
	public function attachments( $reference ) {
		$uploads = wp_upload_dir();
		if ( ! empty( $uploads['error'] ) ) {
			return array();
		}
		$file = trailingslashit( $uploads['basedir'] ) . 'hd-door-designer/enquiries/' . sanitize_file_name( $reference ) . '.png';
		return is_file( $file ) ? array( $file ) : array();
	}

	/** The "come back to your design" link: the visitor's page (on this site only) + ?design=token. */
	public function reload_url( array $p, $token ) {
		return $this->enquiry->build_reload_url( $this->text( $p, 'pageUrl' ), $token );
	}
}
