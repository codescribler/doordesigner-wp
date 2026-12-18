<?php
/**
 * The new designer's Review step: save a design with just an email address, then turn that
 * same record into an enquiry when the customer asks for an exact price. A save is stored
 * and emailed but is not a lead; the quote request is, and fires hd_dd_enquiry_submitted.
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_Save {

	const TOKEN = '(?P<token>[A-Za-z0-9]{10,64})';

	const SAVE_LIMIT  = HD_DD_Design_Store::SAVE_LIMIT;  // kept for callers: the limit lives in the store.
	const SAVE_WINDOW = HD_DD_Design_Store::SAVE_WINDOW;

	/** @var HD_DD_Repository */
	private $repository;

	/** @var HD_DD_Enquiry Shared validation, payload and image helpers. */
	private $enquiry;

	/** @var HD_DD_Design_Store Where the design is written. */
	private $store;

	public function __construct( HD_DD_Repository $repository, HD_DD_Enquiry $enquiry, ?HD_DD_Design_Store $store = null ) {
		$this->repository = $repository;
		$this->enquiry    = $enquiry;
		$this->store      = $store ? $store : new HD_DD_Design_Store( $repository, $enquiry );
	}

	public function register() {
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	public function register_routes() {
		$routes = array(
			'/save'                           => 'rest_save',
			'/save/' . self::TOKEN            => 'rest_update',
			'/save/' . self::TOKEN . '/quote' => 'rest_quote',
			'/save/' . self::TOKEN . '/callback' => 'rest_callback',
		);
		foreach ( $routes as $route => $method ) {
			register_rest_route(
				HD_DD_REST_NS,
				$route,
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, $method ),
					'permission_callback' => array( $this->enquiry, 'check_nonce' ),
				)
			);
		}
	}

	private static function cut( $s, $n ) {
		return function_exists( 'mb_substr' ) ? mb_substr( $s, 0, $n ) : substr( $s, 0, $n );
	}

	/** The saved row for the path token, or null. */
	private function row_of( WP_REST_Request $request ) {
		return $this->repository->get_by_token( (string) $request['token'] );
	}

	private static function kind_of( $row ) {
		return isset( $row->kind ) ? $row->kind : 'enquiry';
	}

	/** POST /save — store a design against an email address. */
	public function rest_save( WP_REST_Request $request ) {
		$s     = $this->store;
		$p     = $s->params( $request );
		$email = $s->email_from( $p );
		if ( is_wp_error( $email ) ) {
			return $email;
		}
		$design = $s->design_from( $p );
		if ( is_wp_error( $design ) ) {
			return $design;
		}
		// The kind column is what makes a row a save. Until the database upgrade has added it, a
		// save would be stored as an enquiry and its price request quietly ignored, so refuse
		// instead: the failure log emails the business and the customer is asked to try again.
		if ( ! HD_DD_Repository::kind_columns_ready() ) {
			return new WP_Error( 'hd_dd_save_unavailable', __( 'Sorry, we could not save your design. Please try again.', 'hd-door-designer' ), array( 'status' => 500 ) );
		}
		// Only requests that would be stored count towards the limit; over it, nothing is stored or sent.
		if ( ! $s->within_limit() ) {
			return $s->rate_limited();
		}
		$flow  = HD_DD_Experiments::canonical_flow( $s->text( $p, 'flow' ) );
		$saved = $s->create(
			array( 'email' => $email, 'design' => $design, 'design_name' => $s->design_name( $design ), 'kind' => 'save', 'flow' => $flow, 'flagged' => $s->flagged( $p ) ),
			$p,
			array( 'kind_on_payload' => true )
		);
		if ( is_wp_error( $saved ) ) {
			return $saved;
		}
		$payload    = $saved['payload'];
		$image      = $saved['image'];
		$reload_url = $s->reload_url( $p, $saved['token'] );
		HD_DD_Save_Mailer::send_owner_saved( $payload, HD_DD_Plugin::settings()['recipient_email'], $image ? array( $image['path'] ) : array(), $reload_url );
		HD_DD_Save_Mailer::send_saver( $payload, $reload_url );

		/** Fires after a design is saved by email (not an enquiry yet). reloadUrl is for listeners only (not stored). */
		do_action( 'hd_dd_design_saved', $payload + array( 'reloadUrl' => $reload_url ), $saved['id'] );

		return new WP_REST_Response( array( 'ok' => true, 'reference' => $saved['reference'], 'token' => $saved['token'] ), 201 );
	}

	/** POST /save/{token} — the saved design was changed. */
	public function rest_update( WP_REST_Request $request ) {
		$s   = $this->store;
		$row = $this->row_of( $request );
		if ( ! $row ) {
			return $s->not_found();
		}
		if ( 'save' !== self::kind_of( $row ) ) {
			return $s->already_enquiry();
		}
		$p      = $s->params( $request );
		$design = $s->design_from( $p );
		if ( is_wp_error( $design ) ) {
			return $design;
		}
		// The design first, and only while the row is still a save (the write is guarded).
		$changed = $s->change_design( $row, $design, $p, 'save', array( 'picture' => false ) );
		if ( is_wp_error( $changed ) ) {
			return $changed;
		}
		// 0 rows can mean "nothing changed" as well as "no longer a save", so look again: a row
		// that became an enquiry meanwhile was not written, and its picture must not be replaced.
		$fresh = $this->repository->get_by_token( (string) $row->token );
		if ( ! $fresh || 'save' !== self::kind_of( $fresh ) ) {
			return $s->already_enquiry();
		}
		$image = $s->picture( $row->reference, $p );
		if ( $image ) {
			$payload          = $changed['payload'];
			$payload['image'] = $image['url'];
			if ( ! $s->write_payload( $row, $payload, 'save' ) ) {
				return $s->write_failed();
			}
		}
		return new WP_REST_Response( array( 'ok' => true ), 200 );
	}

	/** POST /save/{token}/quote — the saver asks for an exact price: this is the enquiry. */
	public function rest_quote( WP_REST_Request $request ) {
		$s   = $this->store;
		$row = $this->row_of( $request );
		if ( ! $row ) {
			return $s->not_found();
		}
		$done = array( 'ok' => true, 'reference' => $row->reference, 'token' => $row->token, 'message' => __( 'Thank you. Your price is on its way.', 'hd-door-designer' ) );
		$kind = self::kind_of( $row );
		if ( 'callback' === $kind ) {
			return $s->already_enquiry(); // a call back was asked for: no price is on its way.
		}
		if ( 'save' !== $kind ) {
			return new WP_REST_Response( $done, 200 ); // a second tap: already an enquiry.
		}

		$p         = $s->params( $request );
		$name      = self::cut( sanitize_text_field( wp_unslash( $s->text( $p, 'name' ) ) ), 190 );
		$postcode  = $this->enquiry->sanitize_postcode( $s->text( $p, 'postcode' ) );
		$telephone = $this->enquiry->sanitize_phone( $s->text( $p, 'telephone' ) );
		$errors    = array();
		if ( '' === $name ) {
			$errors['name'] = __( 'Please enter your name.', 'hd-door-designer' );
		}
		if ( ! $this->enquiry->is_valid_uk_postcode( $postcode ) ) {
			$errors['postcode'] = __( 'Please enter a valid UK postcode.', 'hd-door-designer' );
		}
		if ( $errors ) {
			return $s->invalid( $errors );
		}

		$postcode = self::cut( trim( preg_replace( '/\s+/', ' ', $postcode ) ), 16 );

		// Atomic: only one request can turn this save into an enquiry.
		$claim = $s->claim(
			$row,
			'enquiry',
			array( 'name' => $name, 'telephone' => $telephone, 'postcode' => $postcode ),
			array( 'customer_name' => $name, 'customer_phone' => $telephone, 'customer_postcode' => $postcode )
		);
		if ( false === $claim ) {
			return $s->write_failed();
		}
		if ( 1 !== $claim['claimed'] ) {
			return new WP_REST_Response( $done, 200 ); // someone else got there first.
		}
		$payload = $claim['payload'];

		HD_DD_Mailer::send( $payload, HD_DD_Plugin::settings()['recipient_email'], $s->attachments( $row->reference ) );
		HD_DD_Mailer::send_customer_ack( $payload, $s->reload_url( $p, $row->token ), false );

		/** The same hook an enquiry fires: this is the lead, and the A/B conversion. */
		do_action( 'hd_dd_enquiry_submitted', $payload, (int) $row->id );

		return new WP_REST_Response( $done, 200 );
	}

	/** POST /save/{token}/callback — the saver asks us to ring them. A lead, but not an A/B conversion. */
	public function rest_callback( WP_REST_Request $request ) {
		$s   = $this->store;
		$row = $this->row_of( $request );
		if ( ! $row ) {
			return $s->not_found();
		}
		if ( 'save' !== self::kind_of( $row ) ) {
			return $s->already_enquiry();
		}
		if ( ! $s->within_limit() ) {
			return $s->rate_limited( __( 'Too many requests. Please try again later.', 'hd-door-designer' ) );
		}

		$p         = $s->params( $request );
		$name      = self::cut( sanitize_text_field( wp_unslash( $s->text( $p, 'name' ) ) ), 190 );
		$telephone = $this->enquiry->sanitize_phone( $s->text( $p, 'telephone' ) );
		$errors    = array();
		if ( '' === $name ) {
			$errors['name'] = __( 'Please enter your name.', 'hd-door-designer' );
		}
		if ( '' === $telephone ) {
			$errors['telephone'] = __( 'Please enter a contact number.', 'hd-door-designer' );
		}
		if ( $errors ) {
			return $s->invalid( $errors );
		}

		$claim = $s->claim(
			$row,
			'callback',
			array( 'name' => $name, 'telephone' => $telephone, 'postcode' => '' ),
			array( 'customer_name' => $name, 'customer_phone' => $telephone )
		);
		if ( false === $claim ) {
			return $s->write_failed();
		}
		if ( 1 !== $claim['claimed'] ) {
			return $s->already_enquiry();
		}
		$payload = $claim['payload'];

		$note = sprintf( /* translators: %s: telephone number */ __( 'Call back requested — %s', 'hd-door-designer' ), $telephone );
		HD_DD_Mailer::send( $payload, HD_DD_Plugin::settings()['recipient_email'], $s->attachments( $row->reference ), $note );
		HD_DD_Save_Mailer::send_callback_ack( $payload, $s->reload_url( $p, $row->token ) );

		/** A lead for the business, deliberately not hd_dd_enquiry_submitted (that is the A/B conversion). */
		do_action( 'hd_dd_callback_requested', $payload, (int) $row->id );

		return new WP_REST_Response( array( 'ok' => true, 'reference' => $row->reference ), 201 );
	}
}
