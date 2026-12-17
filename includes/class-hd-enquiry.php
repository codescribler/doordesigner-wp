<?php
/**
 * Enquiry submission endpoint. Validates + sanitises the customer fields, rebuilds
 * the design in Endurance's exact vocabulary from the SERVER-side catalogue (so the
 * stored labels are authoritative, not client-supplied), persists it, and emails it.
 * Its validation and payload helpers are public so HD_DD_Save can reuse them.
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_Enquiry {

	/** @var HD_DD_Repository */
	private $repository;

	/** @var HD_DD_Catalogue */
	private $catalogue;

	public function __construct( HD_DD_Repository $repository, HD_DD_Catalogue $catalogue ) {
		$this->repository = $repository;
		$this->catalogue  = $catalogue;
	}

	/** The server-side catalogue (shared, so it is decoded once per request). */
	public function catalogue() {
		return $this->catalogue;
	}

	public function register() {
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	public function register_routes() {
		register_rest_route(
			HD_DD_REST_NS,
			'/enquiry',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'rest_submit' ),
				'permission_callback' => array( $this, 'check_nonce' ),
			)
		);

		// Reload a saved design by its unguessable token (for the "revisit your design"
		// email link). Public read — it returns ONLY the design choices, never the
		// customer's personal details.
		register_rest_route(
			HD_DD_REST_NS,
			'/design/(?P<token>[A-Za-z0-9]{10,64})',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'rest_get_design' ),
				'permission_callback' => '__return_true',
				'args'                => array(
					'token' => array( 'sanitize_callback' => 'sanitize_text_field' ),
				),
			)
		);

		// A fresh REST nonce for a designer tab left open past the nonce lifetime (see
		// assets/js/api-client.js). Public: anonymous visitors already get the same nonce in
		// the page HTML, and a logged-in visitor's nonce is bound to their own session cookie.
		register_rest_route(
			HD_DD_REST_NS,
			'/nonce',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'rest_get_nonce' ),
				'permission_callback' => '__return_true',
			)
		);
	}

	/**
	 * Return the saved design choices for a reload token. Design only — no name, email,
	 * phone or postcode — so a forwarded link can never leak personal data.
	 */
	public function rest_get_design( WP_REST_Request $request ) {
		$row = $this->repository->get_by_token( (string) $request['token'] );
		if ( ! $row ) {
			return new WP_Error( 'hd_dd_design_not_found', __( 'That saved design could not be found.', 'hd-door-designer' ), array( 'status' => 404 ) );
		}
		$design = json_decode( (string) $row->design, true );
		if ( JSON_ERROR_NONE !== json_last_error() || ! is_array( $design ) ) {
			return new WP_Error( 'hd_dd_design_unreadable', __( 'That saved design could not be read.', 'hd-door-designer' ), array( 'status' => 404 ) );
		}
		return new WP_REST_Response(
			array(
				'design' => $design,
				// Which designer this was saved from, so the link reopens it there; and whether
				// a price has been asked for yet. Still no personal details.
				'flow'   => isset( $row->flow ) ? (string) $row->flow : '',
				'kind'   => ( isset( $row->kind ) && in_array( $row->kind, array( 'save', 'callback' ), true ) ) ? $row->kind : 'enquiry',
			),
			200
		);
	}

	/** Nonce gate. The front-end is given a 'wp_rest' nonce at enqueue time. */
	public function check_nonce( WP_REST_Request $request ) {
		$nonce = $request->get_header( 'X-WP-Nonce' );
		if ( ! $nonce || ! wp_verify_nonce( $nonce, 'wp_rest' ) ) {
			return new WP_Error( 'hd_dd_bad_nonce', __( 'Security check failed. Please reload and try again.', 'hd-door-designer' ), array( 'status' => 403 ) );
		}
		return true;
	}

	/**
	 * Hand the browser a fresh 'wp_rest' nonce. Core resets the current user to 0 for a
	 * nonce-less REST call, so restore the cookie user first — otherwise a logged-in
	 * visitor (e.g. an admin testing the designer) would get a nonce that never verifies.
	 */
	public function rest_get_nonce( WP_REST_Request $request ) {
		$uid = wp_validate_auth_cookie( '', 'logged_in' );
		if ( $uid ) {
			wp_set_current_user( $uid );
		}
		$response = new WP_REST_Response( array( 'nonce' => wp_create_nonce( 'wp_rest' ) ), 200 );
		$response->header( 'Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0' );
		return $response;
	}

	public function rest_submit( WP_REST_Request $request ) {
		$params = $request->get_json_params();
		if ( ! is_array( $params ) ) {
			$params = $request->get_params();
		}

		// Honeypot: the hidden field was filled in. Bots do that — but so does browser and
		// password-manager autofill for REAL customers (a genuine enquiry was lost this way).
		// So a hit is never discarded: it goes through every normal check, is stored and
		// emailed like any other enquiry, and is simply FLAGGED for a second look.
		$flagged = ! empty( $params['hd_hp'] );

		// The classic flow is the A/B control and still posts the ORIGINAL quote form
		// (assets/js/enquiry-quote.js sends form=quote). It keeps the original rules: a
		// consent tick and a telephone number are required. The swipe flow's save form
		// needs neither.
		$quote_form = isset( $params['form'] ) && 'quote' === $params['form'];
		if ( $quote_form && empty( $params['consent'] ) ) {
			return new WP_Error( 'hd_dd_no_consent', __( 'Please agree to be contacted about your enquiry.', 'hd-door-designer' ), array( 'status' => 422 ) );
		}

		// --- Customer fields ------------------------------------------------
		$name      = isset( $params['name'] ) ? sanitize_text_field( wp_unslash( $params['name'] ) ) : '';
		$email     = isset( $params['email'] ) ? sanitize_email( wp_unslash( $params['email'] ) ) : '';
		$telephone = isset( $params['telephone'] ) ? $this->sanitize_phone( $params['telephone'] ) : '';
		$postcode  = isset( $params['postcode'] ) ? $this->sanitize_postcode( $params['postcode'] ) : '';

		$errors = array();
		if ( '' === $name ) {
			$errors['name'] = __( 'Please enter your name.', 'hd-door-designer' );
		}
		if ( ! is_email( $email ) ) {
			$errors['email'] = __( 'Please enter a valid email address.', 'hd-door-designer' );
		}
		if ( $quote_form && '' === $telephone ) {
			$errors['telephone'] = __( 'Please enter a contact number.', 'hd-door-designer' );
		}
		if ( ! $this->is_valid_uk_postcode( $postcode ) ) {
			$errors['postcode'] = __( 'Please enter a valid UK postcode.', 'hd-door-designer' );
		}
		if ( $errors ) {
			return new WP_Error( 'hd_dd_validation', __( 'Please check the highlighted fields.', 'hd-door-designer' ), array( 'status' => 422, 'fields' => $errors ) );
		}

		// --- Design (resolved to authoritative labels) ----------------------
		$submitted_design = isset( $params['design'] ) && is_array( $params['design'] ) ? $params['design'] : array();
		$design = $this->resolve_design( $submitted_design );

		if ( empty( $design ) ) {
			return new WP_Error( 'hd_dd_no_design', __( 'No door design was received. Please start again.', 'hd-door-designer' ), array( 'status' => 422 ) );
		}

		$design_name = $this->clean_design_name( isset( $params['designName'] ) ? $params['designName'] : '', $design );

		// --- Persist + notify ----------------------------------------------
		$saved = $this->repository->insert(
			array(
				'name'        => $name,
				'email'       => $email,
				'telephone'   => $telephone,
				'postcode'    => $postcode,
				'design_name' => $design_name,
				'design'      => $design,
				'status'      => $flagged ? 'flagged' : 'new',
				'payload'     => array(), // filled below once we have the reference.
				'source_ip'   => $this->client_ip(),
				'kind'        => 'enquiry',
				'flow'        => $quote_form ? 'classic' : '',
			)
		);

		if ( is_wp_error( $saved ) ) {
			return new WP_Error( 'hd_dd_save_failed', __( 'Sorry, we could not save your enquiry. Please try again.', 'hd-door-designer' ), array( 'status' => 500 ) );
		}

		// Store what the door actually looks like (the customer-captured preview) alongside the
		// spec, so the request for quote carries the image too.
		$image = $this->store_design_image( $saved['reference'], isset( $params['image'] ) ? (string) $params['image'] : '' );

		$payload = $this->build_payload( $saved['reference'], compact( 'name', 'email', 'telephone', 'postcode' ), $design, $design_name );
		if ( $image ) {
			$payload['image'] = $image['url'];
		}
		if ( $flagged ) {
			$payload['flags'] = array( 'honeypot' );
		}
		// A/B test attribution {experimentId, visitorId, arm}: stored for wp-admin and read by
		// the conversion listener on hd_dd_enquiry_submitted (see HD_DD_Experiments).
		$experiment = ( isset( $params['experiment'] ) && class_exists( 'HD_DD_Experiments' ) ) ? HD_DD_Experiments::sanitize_ref( $params['experiment'] ) : null;
		if ( $experiment ) {
			$payload['experiment'] = $experiment;
		}
		$payload = HD_DD_Found_Via::add_to( $payload, $params );
		$this->repository->update_payload( $saved['id'], $payload );

		$recipient = HD_DD_Plugin::settings()['recipient_email'];
		HD_DD_Mailer::send( $payload, $recipient, $image ? array( $image['path'] ) : array() );

		// Best-effort acknowledgment to the customer with a link to revisit their design.
		// A mail failure here must never affect the saved enquiry, so it's after the persist.
		$reload_url = $this->build_reload_url( isset( $params['pageUrl'] ) ? (string) $params['pageUrl'] : '', $saved['token'] );
		HD_DD_Mailer::send_customer_ack( $payload, $reload_url, $quote_form );

		/** Fires after an enquiry is stored + emailed — hook point for CRM/sheet integrations. */
		do_action( 'hd_dd_enquiry_submitted', $payload, $saved['id'] );

		return new WP_REST_Response(
			array(
				'ok'        => true,
				'reference' => $saved['reference'],
				'token'     => $saved['token'], // lets the thank-you screen offer an instant "revisit your design" link.
				'message'   => $quote_form
					? __( 'Thank you — your design has been sent. We will be in touch shortly.', 'hd-door-designer' )
					: __( 'Thank you — your design is saved. We will send your price shortly.', 'hd-door-designer' ),
			),
			201
		);
	}

	/**
	 * Rebuild the design map using the server catalogue so labels/ids are authoritative
	 * and exact (trailing spaces, odd casing preserved). Falls back to the client-sent
	 * label only when the catalogue can't resolve it.
	 *
	 * @param array $submitted heading => { id, label, style? }
	 * @return array heading => { label, id }
	 */
	public function resolve_design( array $submitted ) {
		$catalogue = $this->catalogue->get();
		$door_type = isset( $submitted['Door Type']['label'] ) ? $submitted['Door Type']['label'] : '';
		$type_node = ( $catalogue && isset( $catalogue[ $door_type ]['fields'] ) ) ? $catalogue[ $door_type ] : null;

		$selected_style = '';
		foreach ( array( 'Door Design', 'Door Style' ) as $style_heading ) {
			if ( isset( $submitted[ $style_heading ]['label'] ) ) {
				$selected_style = $submitted[ $style_heading ]['label'];
				break;
			}
		}

		$out = array();
		foreach ( $submitted as $heading => $choice ) {
			$heading = sanitize_text_field( $heading );
			$id      = isset( $choice['id'] ) ? (int) $choice['id'] : null;
			$label   = isset( $choice['label'] ) ? (string) $choice['label'] : '';

			$authoritative = $type_node ? $this->lookup_label( $type_node, $heading, $id, $selected_style ) : null;
			if ( null !== $authoritative ) {
				$label = $authoritative; // exact string from the catalogue.
			} else {
				// Fallback: keep the client label but strip any markup (no trim, to preserve spacing).
				$label = wp_kses( $label, array() );
			}

			$out[ $heading ] = array(
				'label' => $label,
				'id'    => $id,
			);
		}

		return $out;
	}

	/** Find the exact label for heading+id within a door-type node (incl. per-style glazing). */
	private function lookup_label( array $type_node, $heading, $id, $selected_style ) {
		if ( null === $id ) {
			return null;
		}

		// Glazing lives in glazingByStyle keyed by the selected style.
		if ( in_array( $heading, array( 'Door Glass', 'Glazing' ), true ) && $selected_style && isset( $type_node['glazingByStyle'][ $selected_style ] ) ) {
			foreach ( $type_node['glazingByStyle'][ $selected_style ] as $g ) {
				if ( isset( $g['id'] ) && (int) $g['id'] === $id ) {
					return (string) $g['label'];
				}
			}
		}

		// Sidelight fields live in the type's sidelights node, not in fields.
		$sidelight_map = array(
			'Sidelight Type'  => 'sidelightType',
			'Sidelight Glass' => 'sidelightGlass',
		);
		if ( isset( $sidelight_map[ $heading ], $type_node['sidelights'][ $sidelight_map[ $heading ] ]['choices'] ) ) {
			foreach ( $type_node['sidelights'][ $sidelight_map[ $heading ] ]['choices'] as $c ) {
				if ( isset( $c['id'] ) && (int) $c['id'] === $id ) {
					return (string) $c['label'];
				}
			}
		}

		if ( isset( $type_node['fields'][ $heading ]['choices'] ) ) {
			foreach ( $type_node['fields'][ $heading ]['choices'] as $c ) {
				if ( isset( $c['id'] ) && (int) $c['id'] === $id ) {
					return (string) $c['label'];
				}
			}
		}

		return null;
	}

	/**
	 * The customer's own name for this design ("Front door option 1"), plain text, at most
	 * 80 characters. Blank falls back to a name built from the door, so every save has one.
	 */
	private function clean_design_name( $raw, array $design ) {
		$name = sanitize_text_field( wp_unslash( is_scalar( $raw ) ? (string) $raw : '' ) );
		if ( '' === $name ) {
			$name = self::default_design_name( $design );
		}
		return function_exists( 'mb_substr' ) ? mb_substr( $name, 0, 80 ) : substr( $name, 0, 80 );
	}

	/** "Ketu in Anthracite Grey" — the same default assets/js/enquiry.js pre-fills. */
	public static function default_design_name( array $design ) {
		$pick = function ( array $headings ) use ( $design ) {
			foreach ( $headings as $heading ) {
				if ( isset( $design[ $heading ]['label'] ) && '' !== trim( (string) $design[ $heading ]['label'] ) ) {
					return trim( (string) $design[ $heading ]['label'] );
				}
			}
			return '';
		};
		$style  = $pick( array( 'Door Design', 'Door Style' ) );
		$colour = $pick( array( 'Door Colour (External)', 'Door Colour' ) );
		if ( '' === $style ) {
			return __( 'My door', 'hd-door-designer' );
		}
		/* translators: 1: door design, 2: outside colour */
		return '' === $colour ? $style : sprintf( __( '%1$s in %2$s', 'hd-door-designer' ), $style, $colour );
	}

	/**
	 * Build the "revisit your design" link (designer page + ?design=token). Prefers the
	 * page the customer was actually on (client-supplied) but ONLY if it's on this site —
	 * so a forged pageUrl can never put an off-site link in the email. Falls back to the
	 * configured designer page, then the home URL.
	 */
	public function build_reload_url( $page_url, $token ) {
		$home_host = wp_parse_url( home_url(), PHP_URL_HOST );
		$base      = '';

		$candidate = esc_url_raw( $page_url );
		if ( $candidate && wp_parse_url( $candidate, PHP_URL_HOST ) === $home_host ) {
			$base = $candidate;
		} else {
			$page_id = (int) HD_DD_Plugin::settings()['page_id'];
			$base    = $page_id ? get_permalink( $page_id ) : home_url( '/' );
		}

		return $base ? add_query_arg( 'design', rawurlencode( $token ), $base ) : '';
	}

	/** Assemble the canonical enquiry payload (the shape the quote-creator consumes). */
	public function build_payload( $reference, array $customer, array $design, $design_name = '' ) {
		$handle_label = '';
		if ( isset( $design['Handle']['label'] ) ) {
			$handle_label = $design['Handle']['label'];
		}

		return array(
			'reference'   => $reference,
			'designName'  => $design_name,
			'submittedAt' => gmdate( 'c' ),
			'customer'    => array(
				'name'      => $customer['name'],
				'telephone' => $customer['telephone'],
				'email'     => $customer['email'],
				'postcode'  => $customer['postcode'],
			),
			'design'      => $design,
			'derived'     => array(
				'suggestedLock' => HD_DD_Lock_Deriver::suggest( $handle_label ),
			),
		);
	}

	/**
	 * Decode the PNG data-URL the configurator captured of the composited door and save it to
	 * uploads, so the enquiry record + email carry what the door actually looks like.
	 *
	 * @param string $reference Server-generated, filesystem-safe (HD-YYYY-NNNNNN).
	 * @param string $data_url  data:image/png;base64,... from the front end.
	 * @return array{path:string,url:string}|null
	 */
	public function store_design_image( $reference, $data_url ) {
		if ( '' === $data_url || ! preg_match( '#^data:image/png;base64,#', $data_url ) ) {
			return null;
		}
		$b64 = substr( $data_url, strpos( $data_url, ',' ) + 1 );
		if ( strlen( $b64 ) > 3500000 ) { // ~2.6MB binary cap — guards storage + mail size.
			return null;
		}
		$binary = base64_decode( $b64, true );
		if ( false === $binary || strlen( $binary ) < 8 || "\x89PNG\r\n\x1a\n" !== substr( $binary, 0, 8 ) ) {
			return null; // not a real PNG
		}

		$uploads = wp_upload_dir();
		if ( ! empty( $uploads['error'] ) ) {
			return null;
		}
		$dir = trailingslashit( $uploads['basedir'] ) . 'hd-door-designer/enquiries';
		if ( ! wp_mkdir_p( $dir ) ) {
			return null;
		}
		$name = sanitize_file_name( $reference ) . '.png';
		$file = trailingslashit( $dir ) . $name;

		// Atomic write (temp + rename), matching the image proxy's storage pattern.
		$tmp = $file . '.tmp.' . wp_generate_password( 8, false );
		if ( false === file_put_contents( $tmp, $binary ) ) { // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_file_put_contents
			return null;
		}
		if ( ! @rename( $tmp, $file ) ) { // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			@unlink( $tmp ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			return null;
		}

		return array(
			'path' => $file,
			'url'  => trailingslashit( $uploads['baseurl'] ) . 'hd-door-designer/enquiries/' . $name,
		);
	}

	// -------------------------------------------------------------------
	// Sanitisers / validators
	// -------------------------------------------------------------------
	public function sanitize_phone( $raw ) {
		$raw = wp_unslash( (string) $raw );
		$clean = trim( preg_replace( '/[^0-9\+\(\)\s\-]/', '', $raw ) );
		return trim( substr( $clean, 0, 40 ) );
	}

	public function sanitize_postcode( $raw ) {
		$raw = strtoupper( trim( wp_unslash( (string) $raw ) ) );
		return preg_replace( '/[^A-Z0-9 ]/', '', $raw );
	}

	public function is_valid_uk_postcode( $postcode ) {
		// Loose UK postcode pattern (validation is tightened at survey, not here).
		$normalised = strtoupper( preg_replace( '/\s+/', '', (string) $postcode ) );
		return (bool) preg_match( '/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/', $normalised );
	}

	public function client_ip() {
		$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		return ( $ip && filter_var( $ip, FILTER_VALIDATE_IP ) ) ? $ip : '';
	}
}
