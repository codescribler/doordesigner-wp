<?php
/**
 * Designer 4 REST routes and the helpers they share. In this flow an email address sent beside
 * the finished door IS the price request and the lead: POST d4/lead stores the door as an
 * enquiry (through HD_DD_Design_Store), queues the manager event, emails the visitor their link
 * and tells the business. Any designer in hd_dd_lead_flows can save this way.
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_D4 {

	/** The flow d4/lead stores when the request names no other lead flow. */
	const FLOW = 'designer4';

	/** Calls per IP per hour to d4/designs, d4/door/{token}, its /remove and d4/details (autosave is chatty). */
	const READ_LIMIT  = 240;
	const READ_WINDOW = 3600;

	/** @var HD_DD_Repository */
	private $repository;

	/** @var HD_DD_Enquiry Shared validation, payload and image helpers. */
	private $enquiry;

	/** @var HD_DD_Design_Store Where the doors are written (the other Designer 4 routes use it too). */
	public $store;

	/** @var HD_DD_D4_Doors The endpoints used after the lead (list, add, change, remove). */
	public $doors;

	/** @var HD_DD_D4_Details The details endpoint. */
	public $details;

	public function __construct( HD_DD_Repository $repository, HD_DD_Enquiry $enquiry, ?HD_DD_Design_Store $store = null ) {
		$this->repository = $repository;
		$this->enquiry    = $enquiry;
		$this->store      = $store ? $store : new HD_DD_Design_Store( $repository, $enquiry );
		$this->doors      = new HD_DD_D4_Doors( $this, $repository, $enquiry );
		$this->details    = new HD_DD_D4_Details( $this, $this->doors, $repository, $enquiry );
	}

	/**
	 * The flows that save the "email is the lead, then My designs" way. Filter hd_dd_lead_flows to
	 * add a designer; its doors then use these routes and list in My designs like Designer 4's.
	 */
	public static function lead_flows() {
		return array_values( array_filter( (array) apply_filters( 'hd_dd_lead_flows', array( self::FLOW ) ), 'is_string' ) );
	}

	public static function is_lead_flow( $flow ) {
		return is_string( $flow ) && in_array( $flow, self::lead_flows(), true );
	}

	public function register() {
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	public function register_routes() {
		register_rest_route(
			HD_DD_REST_NS,
			'/d4/lead',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'rest_lead' ),
				'permission_callback' => array( $this->enquiry, 'check_nonce' ),
			)
		);
		$token = '(?P<token>[A-Za-z0-9]+)';
		$posts = array(
			'/d4/designs'                  => array( $this->doors, 'rest_designs' ),
			'/d4/door'                     => array( $this->doors, 'rest_add' ),
			'/d4/door/' . $token           => array( $this->doors, 'rest_change' ),
			'/d4/door/' . $token . '/remove' => array( $this->doors, 'rest_remove' ),
			'/d4/details'                  => array( $this->details, 'rest_details' ),
		);
		foreach ( $posts as $route => $callback ) {
			register_rest_route( HD_DD_REST_NS, $route, array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => $callback, 'permission_callback' => array( $this->enquiry, 'check_nonce' ) ) );
		}
	}

	// -------------------------------------------------------------------
	// Shared helpers (the other Designer 4 endpoints build on these)
	// -------------------------------------------------------------------
	/**
	 * Null when a Designer 4 route may run. 503 while the database upgrade has not added the
	 * Designer 4 columns (saves and enquiries keep working meanwhile: they need only kind/flow).
	 */
	public function unavailable() {
		if ( HD_DD_Repository::schema_current() ) {
			return null;
		}
		return new WP_Error( 'hd_dd_unavailable', __( 'Sorry, this is not available just now. Please try again later.', 'hd-door-designer' ), array( 'status' => 503 ) );
	}

	/**
	 * Null while this IP is within READ_LIMIT calls this hour to the read and door routes, else a
	 * 429. A transient keyed by IP, like the save limit; leads and added doors do not count.
	 */
	public function over_read_limit() {
		$key = 'hd_dd_d4_read_' . md5( (string) $this->enquiry->client_ip() );
		$hit = get_transient( $key );
		$now = time();
		if ( ! is_array( $hit ) || ! isset( $hit['n'], $hit['until'] ) || $hit['until'] <= $now ) {
			$hit = array( 'n' => 0, 'until' => $now + self::READ_WINDOW );
		}
		if ( $hit['n'] >= self::READ_LIMIT ) {
			return new WP_Error( 'hd_dd_rate_limited', __( 'Too many requests from this connection. Please try again later.', 'hd-door-designer' ), array( 'status' => 429 ) );
		}
		$hit['n']++;
		set_transient( $key, $hit, max( 1, $hit['until'] - $now ) );
		return null;
	}

	/** The submitted design, resolved and checked for a handle; or a WP_Error. */
	public function design_with_handle( array $p ) {
		$design = $this->store->design_from( $p );
		if ( ! is_wp_error( $design ) && ! HD_DD_D4_Access::has_handle( $design ) ) {
			return $this->store->invalid( array( 'handle' => __( 'Oops, your door needs a handle to be saved.', 'hd-door-designer' ) ) );
		}
		return $design;
	}

	/** The payload keys a lead-flow door adds before its picture and before its A/B arm. */
	public function door_options( array $p, $image_always = false ) {
		$effort = HD_DD_D4_Effort::clean( isset( $p['effort'] ) ? $p['effort'] : null );
		$before = $effort ? array( 'effort' => $effort ) : array();
		// Started from a featured door (?featured=ID, class-hd-d4-featured.php): {id, name}, for the badge.
		$featured = class_exists( 'HD_DD_D4_Featured' ) ? HD_DD_D4_Featured::tag( $p ) : null;
		if ( $featured ) {
			$before['featured'] = $featured;
		}
		return array(
			'kind_on_payload'   => true,
			'flow_on_payload'   => true,
			'before_image'      => array( 'pageUrl' => HD_DD_D4_Access::page_base( $this->store->text( $p, 'pageUrl' ) ) ),
			'image_always'      => $image_always,
			// How much designing went into the door (HD_DD_D4_Effort): shown to the business, never a gate.
			'before_experiment' => $before,
			'found_via'         => true,
		);
	}

	/** Effort kept on a changed door: the larger of what is stored and what has just arrived. */
	public static function merge_effort( array $p ) {
		return function ( array $payload ) use ( $p ) {
			$effort = HD_DD_D4_Effort::merge( isset( $payload['effort'] ) ? $payload['effort'] : null, isset( $p['effort'] ) ? $p['effort'] : null );
			if ( $effort ) {
				$payload['effort'] = $effort;
			}
			return $payload;
		};
	}

	/** The visitor's own row for this token, or null: a live lead-flow enquiry with the same email. */
	private function own_live_row( $token, $email ) {
		$row = '' !== $token ? $this->repository->get_by_token( $token ) : null;
		if ( ! $row || ! self::is_lead_flow( $row->flow ) || 'enquiry' !== $row->kind || ! empty( $row->removed_at ) ) {
			return null;
		}
		return 0 === strcasecmp( trim( (string) $row->customer_email ), $email ) ? $row : null;
	}

	// -------------------------------------------------------------------
	// POST d4/lead
	// -------------------------------------------------------------------
	public function rest_lead( WP_REST_Request $request ) {
		$down = $this->unavailable();
		if ( $down ) {
			return $down;
		}
		$s     = $this->store;
		$p     = $s->params( $request );
		$email = $s->email_from( $p );
		if ( is_wp_error( $email ) ) {
			return $email;
		}
		$design = $this->design_with_handle( $p );
		if ( is_wp_error( $design ) ) {
			return $design;
		}
		if ( ! $s->within_limit() ) {
			return $s->rate_limited();
		}
		// A filled hidden field is usually autofill on a real customer: treat it as real, flag it. A
		// flagged request never edits an existing door.
		$flagged = $s->flagged( $p );
		$own     = $flagged ? null : $this->own_live_row( $s->text( $p, 'token' ), $email );
		return $own ? $this->change_door( $own, $design, $p ) : $this->add_door( $email, $design, $flagged, $p );
	}

	/** Sent again in the same visit (back, change, send again): update the one row, queue door_changed. */
	private function change_door( $row, array $design, array $p ) {
		$changed = $this->store->change_design( $row, $design, $p, 'enquiry', array( 'extras' => self::merge_effort( $p ) ) );
		if ( is_wp_error( $changed ) ) {
			return $changed;
		}
		HD_DD_D4_Events::send( 'door_changed', $this->repository->get( $row->id ) );
		return new WP_REST_Response( array( 'ok' => true, 'token' => $row->token, 'reference' => $row->reference ), 200 );
	}

	/** The flow a new lead is stored under: the request's, when it is a lead flow, else Designer 4. */
	private function flow_of( array $p ) {
		$flow = HD_DD_Experiments::canonical_flow( $this->store->text( $p, 'flow' ) );
		return self::is_lead_flow( $flow ) ? $flow : self::FLOW;
	}

	/** A new door: store it as an enquiry, queue door_added, email the visitor and the business. */
	private function add_door( $email, array $design, $flagged, array $p ) {
		$saved = $this->store->create(
			array( 'email' => $email, 'design' => $design, 'design_name' => $this->store->design_name( $design ), 'kind' => 'enquiry', 'flow' => $this->flow_of( $p ), 'flagged' => $flagged ),
			$p,
			$this->door_options( $p )
		);
		if ( is_wp_error( $saved ) ) {
			return $saved;
		}
		$payload = $saved['payload'];
		$image   = $saved['image'];

		$row = $this->repository->get( $saved['id'] );
		HD_DD_D4_Mailer::send_link( $payload, HD_DD_D4_Access::designs_url( $payload['pageUrl'], $row ) );
		$queued = HD_DD_D4_Events::send( 'door_added', $row ) > 0;
		HD_DD_D4_Mailer::send_owner_lead( $payload, HD_DD_Plugin::settings()['recipient_email'], $image ? array( $image['path'] ) : array(), $queued );

		/** The lead, and the A/B conversion (same hook an enquiry fires). Not hd_dd_design_saved: no follow-up sequence. */
		do_action( 'hd_dd_enquiry_submitted', $payload, (int) $saved['id'] );

		return new WP_REST_Response( array( 'ok' => true, 'token' => $saved['token'], 'reference' => $saved['reference'] ), 200 );
	}
}
