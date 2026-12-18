<?php
/**
 * Featured doors: an admin designs a door in Designer 4 and saves it under a link
 * (the designer page + ?featured=ID) to put under a studio photo. Anyone who opens the link gets
 * that door as their own Designer 4 door; it is only stored for them, the normal way (d4/lead or
 * d4/door), once they send their email. Opening a link stores nothing.
 *
 * Featured doors live in one option (hd_dd_featured_doors, not autoloaded, at most MAX), keyed by
 * a random 16-character id: {name, design, on, created, updated, by, page}. They are not
 * enquiries, so they never reach Door Enquiries, the emails, the manager or the A/B counts.
 *
 *   POST d4/featured        make one (manage_options + REST nonce)    -> {ok, id, url, name}
 *   POST d4/featured/{id}   change it in place, same link (same checks)
 *   GET  d4/featured/{id}   public: {ok, name, design}; 404 when unknown, off or badly formed
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_D4_Featured {

	const OPTION = 'hd_dd_featured_doors';
	const MAX    = 200;
	const CAP    = 'manage_options';
	const ID     = '/^[a-f0-9]{16}$/';

	/** @var HD_DD_D4 The Designer 4 routes: its design check and read limit are used here. */
	private $d4;

	public function __construct( HD_DD_D4 $d4 ) {
		$this->d4 = $d4;
	}

	public function register() {
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
	}

	public function register_routes() {
		register_rest_route( HD_DD_REST_NS, '/d4/featured', array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'rest_create' ), 'permission_callback' => array( $this, 'can_make' ) ) );
		register_rest_route(
			HD_DD_REST_NS,
			'/d4/featured/(?P<id>[A-Za-z0-9_-]{1,64})',
			array(
				array( 'methods' => WP_REST_Server::READABLE, 'callback' => array( $this, 'rest_get' ), 'permission_callback' => '__return_true' ),
				array( 'methods' => WP_REST_Server::CREATABLE, 'callback' => array( $this, 'rest_update' ), 'permission_callback' => array( $this, 'can_make' ) ),
			)
		);
	}

	// -------------------------------------------------------------------
	// The stored doors
	// -------------------------------------------------------------------
	/** Every featured door, id => record. */
	public static function all() {
		$all = get_option( self::OPTION, array() );
		return is_array( $all ) ? $all : array();
	}

	public static function save_all( array $all ) {
		return update_option( self::OPTION, $all, false );
	}

	/** One door's record, or null (a badly formed id is never looked up). */
	public static function get( $id ) {
		if ( ! is_string( $id ) || ! preg_match( self::ID, $id ) ) {
			return null;
		}
		$all = self::all();
		return ( isset( $all[ $id ] ) && is_array( $all[ $id ] ) ) ? $all[ $id ] : null;
	}

	/** The link to a door: its page (on this site only, else the designer page) + ?featured=id. */
	public static function url( $id, $page = '' ) {
		$base = HD_DD_D4_Access::page_base( $page );
		return '' === $base ? '' : add_query_arg( 'featured', $id, $base );
	}

	/** A name cleaned for storing: plain text, at most 80 characters. */
	public static function clean_name( $name ) {
		$name = sanitize_text_field( is_scalar( $name ) ? (string) $name : '' );
		return function_exists( 'mb_substr' ) ? mb_substr( $name, 0, 80 ) : substr( $name, 0, 80 );
	}

	/**
	 * What a lead or added door that started from a featured door carries: {id, name}, or null
	 * when the request names none, or one that does not exist.
	 */
	public static function tag( array $p ) {
		$id  = ( isset( $p['featured'] ) && is_string( $p['featured'] ) ) ? $p['featured'] : '';
		$rec = self::get( $id );
		return $rec ? array( 'id' => $id, 'name' => (string) $rec['name'] ) : null;
	}

	// -------------------------------------------------------------------
	// Routes
	// -------------------------------------------------------------------
	/** Making or changing one: a good REST nonce and manage_options, else 403. */
	public function can_make( WP_REST_Request $request ) {
		$nonce = $request->get_header( 'X-WP-Nonce' );
		if ( ! $nonce || ! wp_verify_nonce( $nonce, 'wp_rest' ) || ! current_user_can( self::CAP ) ) {
			return new WP_Error( 'hd_dd_forbidden', __( 'Only a signed-in admin can save featured doors.', 'hd-door-designer' ), array( 'status' => 403 ) );
		}
		return true;
	}

	private function not_found() {
		return new WP_Error( 'hd_dd_featured_not_found', __( 'Sorry, that door isn\'t available any more.', 'hd-door-designer' ), array( 'status' => 404 ) );
	}

	private function id_of( WP_REST_Request $request ) {
		$url = $request->get_url_params();
		return isset( $url['id'] ) ? (string) $url['id'] : '';
	}

	/** The request's name and checked design, or the error (the same 422s as any Designer 4 save). */
	private function input( WP_REST_Request $request ) {
		$p      = $this->d4->store->params( $request );
		$design = $this->d4->design_with_handle( $p );
		if ( is_wp_error( $design ) ) {
			return $design;
		}
		$name = self::clean_name( isset( $p['name'] ) ? $p['name'] : '' );
		return array(
			'design' => $design,
			'name'   => $name, // '' when none was typed: the caller decides the fallback.
			'page'   => HD_DD_D4_Access::page_base( $this->d4->store->text( $p, 'pageUrl' ) ),
		);
	}

	private function reply( $id, array $rec ) {
		return new WP_REST_Response( array( 'ok' => true, 'id' => $id, 'url' => self::url( $id, $rec['page'] ), 'name' => $rec['name'] ), 200 );
	}

	public function rest_create( WP_REST_Request $request ) {
		$in = $this->input( $request );
		if ( is_wp_error( $in ) ) {
			return $in;
		}
		$all = self::all();
		if ( count( $all ) >= self::MAX ) {
			/* translators: %d: the most featured doors there can be */
			return new WP_Error( 'hd_dd_featured_full', sprintf( __( 'There are already %d featured doors. Delete one in wp-admin first.', 'hd-door-designer' ), self::MAX ), array( 'status' => 409 ) );
		}
		do {
			$id = bin2hex( random_bytes( 8 ) );
		} while ( isset( $all[ $id ] ) );
		if ( '' === $in['name'] ) {
			$in['name'] = $this->d4->store->design_name( $in['design'] );
		}
		$now        = current_time( 'mysql' );
		$all[ $id ] = $in + array( 'on' => true, 'created' => $now, 'updated' => $now, 'by' => get_current_user_id() );
		self::save_all( $all );
		return $this->reply( $id, $all[ $id ] );
	}

	public function rest_update( WP_REST_Request $request ) {
		$id  = $this->id_of( $request );
		$rec = self::get( $id );
		if ( ! $rec ) {
			return $this->not_found();
		}
		$in = $this->input( $request );
		if ( is_wp_error( $in ) ) {
			return $in;
		}
		if ( '' === $in['name'] ) {
			$in['name'] = (string) $rec['name'];   // no name sent: the one it has stays
		}
		$all        = self::all();
		$all[ $id ] = array_merge( $rec, $in, array( 'updated' => current_time( 'mysql' ), 'by' => get_current_user_id() ) );
		self::save_all( $all );
		return $this->reply( $id, $all[ $id ] );
	}

	/** Public, like GET design/{token}: only the name and the design. Counted toward the read limit. */
	public function rest_get( WP_REST_Request $request ) {
		$limited = $this->d4->over_read_limit();
		if ( $limited ) {
			return $limited;
		}
		$rec = self::get( $this->id_of( $request ) );
		if ( ! $rec || empty( $rec['on'] ) || empty( $rec['design'] ) ) {
			return $this->not_found();
		}
		return new WP_REST_Response( array( 'ok' => true, 'name' => (string) $rec['name'], 'design' => $rec['design'] ), 200 );
	}
}
