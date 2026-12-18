<?php
/**
 * Featured doors: an admin saves a Designer 4 door under a link (?featured=ID) that anyone can
 * open as their own door. Who may make one, what it must be, the public read, the update in
 * place, the lead tag, the wp-admin actions, and that none of it touches the enquiries table.
 * Run: php tests/php/d4-featured.test.php
 */
require __DIR__ . '/d4-helpers.php';
require_once HD_DD_DIR . 'includes/class-hd-d4-featured.php';
require_once HD_DD_DIR . 'includes/class-hd-d4-featured-admin.php';

$F = 'HD_DD_D4_Featured';

function hdf_d4() {
	$repo = new HD_DD_Repository();
	return new HD_DD_D4( $repo, new HD_DD_Enquiry( $repo, new HD_DD_Catalogue() ) );
}
function hdf_api() { return new HD_DD_D4_Featured( hdf_d4() ); }
function hdf_nonce() { return array( 'X-WP-Nonce' => wp_create_nonce( 'wp_rest' ) ); }
function hdf_body( array $over = array() ) {
	return array_merge( array( 'name' => 'Etna in French Navy', 'design' => hd_d4_design(), 'pageUrl' => 'https://example.test/door-designer/' ), $over );
}
/** Run a route as WordPress does: the permission check first, then the callback. */
function hdf_call( $method, $route, $body = null, array $headers = array(), array $url = array() ) {
	$api  = hdf_api();
	$GLOBALS['hd_test_routes'] = array();
	$api->register_routes();
	$path = null;
	foreach ( $GLOBALS['hd_test_routes'] as $pattern => $args ) {
		if ( preg_match( '#^' . $pattern . '$#', $route ) ) { $path = $pattern; break; }
	}
	if ( null === $path ) { return new WP_REST_Response( array( 'code' => 'rest_no_route' ), 404 ); }
	$eps = $GLOBALS['hd_test_routes'][ $path ];
	foreach ( isset( $eps['methods'] ) ? array( $eps ) : $eps as $ep ) {
		if ( ! is_array( $ep ) || ! isset( $ep['methods'] ) ) { continue; }
		if ( false === strpos( (string) $ep['methods'], $method ) ) { continue; }
		$r = hd_test_request( $method, '/hd-door-designer/v1' . $route, $body, $headers );
		preg_match( '#^' . $path . '$#', $route, $m );
		$r->set_url_params( array_filter( $m, 'is_string', ARRAY_FILTER_USE_KEY ) );
		$ok = call_user_func( $ep['permission_callback'], $r );
		if ( is_wp_error( $ok ) ) { return hd_test_error_to_response( $ok ); }
		$out = call_user_func( $ep['callback'], $r );
		return is_wp_error( $out ) ? hd_test_error_to_response( $out ) : $out;
	}
	return new WP_REST_Response( array( 'code' => 'rest_no_route' ), 404 );
}
function hdf_stored() { return get_option( 'hd_dd_featured_doors', array() ); }

// --- 1. Only an admin with a good nonce may make one -------------------------------------------
hd_d4_reset();
$GLOBALS['hd_test_can'] = false;   // logged out
$r = hdf_call( 'POST', '/d4/featured', hdf_body(), hdf_nonce() );
check( 403 === $r->get_status(), 'logged out: 403 (' . $r->get_status() . ')' );
$GLOBALS['hd_test_user_id'] = 7;   // signed in, no admin rights
$r = hdf_call( 'POST', '/d4/featured', hdf_body(), hdf_nonce() );
check( 403 === $r->get_status(), 'signed in without manage_options: 403' );
$GLOBALS['hd_test_can'] = true;
$r = hdf_call( 'POST', '/d4/featured', hdf_body(), array( 'X-WP-Nonce' => 'bad' ) );
check( 403 === $r->get_status(), 'an admin with a bad nonce: 403' );
$r = hdf_call( 'POST', '/d4/featured', hdf_body() );
check( 403 === $r->get_status(), 'an admin with no nonce: 403' );
check( array() === hdf_stored(), 'nothing stored by a refused request' );

// --- 2. It must have a handle and a design -------------------------------------------------------
$r = hdf_call( 'POST', '/d4/featured', hdf_body( array( 'design' => hd_d4_design( null ) ) ), hdf_nonce() );
check( 422 === $r->get_status() && isset( $r->get_data()['data']['fields']['handle'] ), 'no handle: the usual 422 with the handle line' );
$r = hdf_call( 'POST', '/d4/featured', hdf_body( array( 'design' => hd_d4_design( 'No Handle ' ) ) ), hdf_nonce() );
check( 422 === $r->get_status(), '"No Handle": 422' );
$r = hdf_call( 'POST', '/d4/featured', hdf_body( array( 'design' => array() ) ), hdf_nonce() );
check( 422 === $r->get_status() && 'hd_dd_no_design' === $r->get_data()['code'], 'no design: 422 no design' );
check( array() === hdf_stored(), 'nothing stored by a refused design' );

// --- 3. Made: a random 16-character id, the link, stored apart from the enquiries ---------------
$r = hdf_call( 'POST', '/d4/featured', hdf_body( array( 'name' => '  <b>Studio</b> door ' . str_repeat( 'x', 100 ) ) ), hdf_nonce() );
check( 200 === $r->get_status(), 'admin with a nonce: made (' . $r->get_status() . ')' );
$made = $r->get_data();
check( isset( $made['id'] ) && preg_match( '/^[a-f0-9]{16}$/', $made['id'] ), '16 hex characters: ' . ( isset( $made['id'] ) ? $made['id'] : '' ) );
check( 'https://example.test/door-designer/?featured=' . $made['id'] === $made['url'], 'the link is the page with ?featured=id: ' . $made['url'] );
$all = hdf_stored();
check( 1 === count( $all ) && isset( $all[ $made['id'] ] ), 'stored under its id' );
$rec = $all[ $made['id'] ];
check( 80 === strlen( $rec['name'] ) && 0 === strpos( $rec['name'], 'Studio door' ), 'name cleaned and cut to 80: ' . $rec['name'] );
check( true === $rec['on'] && 7 === $rec['by'] && '' !== $rec['created'] && 'Pull Handle' === $rec['design']['Handle']['label'], 'on, by whom, when, and the design' );
check( empty( $GLOBALS['wpdb']->rows ), 'no enquiry row' );
check( empty( $GLOBALS['hd_test_mail'] ), 'no email' );
$r2 = hdf_call( 'POST', '/d4/featured', hdf_body( array( 'name' => '' ) ), hdf_nonce() );
check( $r2->get_data()['id'] !== $made['id'], 'each door gets its own id' );
check( '' !== hdf_stored()[ $r2->get_data()['id'] ]['name'], 'an empty name falls back to the door\'s own name' );
$GLOBALS['hd_test_options']['hd_dd_settings'] = array( 'page_id' => 5 );   // the designer page (get_permalink stub)
$r3 = hdf_call( 'POST', '/d4/featured', hdf_body( array( 'pageUrl' => 'https://evil.example/x' ) ), hdf_nonce() );
check( 0 === strpos( $r3->get_data()['url'], 'https://example.test/door-designer/?featured=' ), 'an off-site page is never the link' );

// --- 4. The public read --------------------------------------------------------------------------
$GLOBALS['hd_test_can'] = false; $GLOBALS['hd_test_user_id'] = 0;
$g = hdf_call( 'GET', '/d4/featured/' . $made['id'] );
check( 200 === $g->get_status(), 'anyone may read a live door' );
check( array( 'design', 'name' ) === array_values( array_diff( array_keys( $g->get_data() ), array( 'ok' ) ) ) || array( 'name', 'design' ) === array_values( array_diff( array_keys( $g->get_data() ), array( 'ok' ) ) ), 'only its name and design: ' . implode( ',', array_keys( $g->get_data() ) ) );
check( $rec['name'] === $g->get_data()['name'] && 'Pull Handle' === $g->get_data()['design']['Handle']['label'], 'as saved' );
check( 404 === hdf_call( 'GET', '/d4/featured/0123456789abcdef' )->get_status(), 'an unknown id: 404' );
check( 404 === hdf_call( 'GET', '/d4/featured/NOT-AN-ID' )->get_status(), 'a badly formed id: 404' );
check( 404 === hdf_call( 'GET', '/d4/featured/' . strtoupper( $made['id'] ) )->get_status(), 'upper case is not an id: 404' );
$all = hdf_stored(); $all[ $made['id'] ]['on'] = false; update_option( 'hd_dd_featured_doors', $all, false );
check( 404 === hdf_call( 'GET', '/d4/featured/' . $made['id'] )->get_status(), 'a door turned off: 404' );
$all[ $made['id'] ]['on'] = true; update_option( 'hd_dd_featured_doors', $all, false );
// Counted toward the read limit.
$GLOBALS['hd_test_transients'] = array();
for ( $i = 0; $i < HD_DD_D4::READ_LIMIT; $i++ ) { hdf_call( 'GET', '/d4/featured/0123456789abcdef' ); }
check( 429 === hdf_call( 'GET', '/d4/featured/' . $made['id'] )->get_status(), 'past the read limit: 429' );
$GLOBALS['hd_test_transients'] = array();
check( empty( $GLOBALS['wpdb']->rows ), 'reading creates nothing' );

// --- 5. Updated in place (the link never changes) -------------------------------------------------
$GLOBALS['hd_test_user_id'] = 7;
$u = hdf_call( 'POST', '/d4/featured/' . $made['id'], hdf_body( array( 'name' => 'Studio Navy', 'design' => hd_d4_design( 'Lever/Lever', 'Anthracite Grey' ) ) ), hdf_nonce() );
check( 403 === $u->get_status(), 'update: a non-admin is refused' );
$GLOBALS['hd_test_can'] = true;
$u = hdf_call( 'POST', '/d4/featured/' . $made['id'], hdf_body( array( 'name' => 'Studio Navy', 'design' => hd_d4_design( 'Lever/Lever', 'Anthracite Grey' ) ) ), array( 'X-WP-Nonce' => 'bad' ) );
check( 403 === $u->get_status(), 'update: a bad nonce is refused' );
$u = hdf_call( 'POST', '/d4/featured/' . $made['id'], hdf_body( array( 'design' => hd_d4_design( null ) ) ), hdf_nonce() );
check( 422 === $u->get_status(), 'update: no handle is refused' );
$u = hdf_call( 'POST', '/d4/featured/' . $made['id'], hdf_body( array( 'name' => 'Studio Navy', 'design' => hd_d4_design( 'Lever/Lever', 'Anthracite Grey' ) ) ), hdf_nonce() );
check( 200 === $u->get_status() && $made['id'] === $u->get_data()['id'] && $made['url'] === $u->get_data()['url'], 'update keeps the id and link' );
$rec2 = hdf_stored()[ $made['id'] ];
check( 'Studio Navy' === $rec2['name'] && 'Anthracite Grey' === $rec2['design']['Door Colour (External)']['label'] && $rec['created'] === $rec2['created'], 'the door and name change, the date made stays' );
check( 404 === hdf_call( 'POST', '/d4/featured/0123456789abcdef', hdf_body(), hdf_nonce() )->get_status(), 'update of an unknown id: 404' );

// --- 6. A lead that started from it is tagged; an unknown id is ignored ----------------------------
hd_d4_reset();
update_option( 'hd_dd_featured_doors', array( 'aaaaaaaaaaaaaaaa' => array( 'name' => 'Studio Navy', 'design' => hd_d4_design(), 'on' => true, 'created' => 'x', 'updated' => 'x', 'by' => 1, 'page' => '' ) ), false );
$lead = hd_d4_lead( array( 'featured' => 'aaaaaaaaaaaaaaaa' ) );
check( 200 === $lead->get_status(), 'the lead is sent as normal' );
$row = $GLOBALS['wpdb']->rows[0];
$pl  = json_decode( $row['payload'], true );
check( array( 'id' => 'aaaaaaaaaaaaaaaa', 'name' => 'Studio Navy' ) === $pl['featured'], 'the lead carries featured {id, name}' );
check( 2 <= count( $GLOBALS['hd_test_mail'] ), 'and every email still goes' );
check( empty( $pl['experiment'] ), 'no A/B arm on it' );
$badge = HD_DD_D4_Admin::badges( (object) ( $row + array( 'removed_at' => null, 'doorway_at' => null, 'details_at' => null ) ) );
check( false !== strpos( $badge, 'From featured door: Studio Navy' ), 'Door Enquiries shows the badge' );
hd_d4_reset();
hd_d4_lead( array( 'featured' => 'bbbbbbbbbbbbbbbb' ) );
check( ! isset( json_decode( $GLOBALS['wpdb']->rows[0]['payload'], true )['featured'] ), 'an unknown id is ignored' );
hd_d4_reset();
hd_d4_lead( array( 'featured' => array( 'x' ) ) );
check( ! isset( json_decode( $GLOBALS['wpdb']->rows[0]['payload'], true )['featured'] ), 'a non-string id is ignored' );
hd_d4_reset();
hd_d4_lead();
$plain = json_decode( $GLOBALS['wpdb']->rows[0]['payload'], true );
check( ! isset( $plain['featured'] ), 'an ordinary lead has no featured key' );
check( 1 === substr_count( HD_DD_D4_Admin::badges( (object) array( 'flow' => 'designer4', 'kind' => 'enquiry', 'payload' => wp_json_encode( array( 'effort' => array( 'seconds' => 300, 'changes' => 9 ) ) ) ) ), '9 changes over 5 min' ), 'the effort pill is printed once' );

// --- 7. wp-admin: Featured doors -------------------------------------------------------------------
$A = 'HD_DD_D4_Featured_Admin';
hd_d4_reset();
update_option( 'hd_dd_featured_doors', array( 'cccccccccccccccc' => array( 'name' => 'Studio', 'design' => hd_d4_design(), 'on' => true, 'created' => '2026-12-01 10:00:00', 'updated' => 'x', 'by' => 1, 'page' => 'https://example.test/door-designer/' ) ), false );
$good = wp_create_nonce( $A::ACTION );
$GLOBALS['hd_test_can'] = false;
check( false === $A::permitted( $good ), 'a non-admin may not change featured doors' );
$GLOBALS['hd_test_can'] = true;
check( false === $A::permitted( 'bad' ), 'nor may a bad nonce' );
check( true === $A::permitted( $good ), 'an admin with the nonce may' );
check( 'off' === $A::apply( array( 'do' => 'toggle', 'id' => 'cccccccccccccccc' ) ), 'turn off' );
check( false === hdf_stored()['cccccccccccccccc']['on'], 'stored as off' );
check( 'on' === $A::apply( array( 'do' => 'toggle', 'id' => 'cccccccccccccccc' ) ) && true === hdf_stored()['cccccccccccccccc']['on'], 'and on again' );
check( 'renamed' === $A::apply( array( 'do' => 'rename', 'id' => 'cccccccccccccccc', 'name' => ' <i>Hall</i> door ' ) ) && 'Hall door' === hdf_stored()['cccccccccccccccc']['name'], 'renamed, cleaned' );
check( 'unchanged' === $A::apply( array( 'do' => 'rename', 'id' => 'cccccccccccccccc', 'name' => '   ' ) ) && 'Hall door' === hdf_stored()['cccccccccccccccc']['name'], 'an empty name changes nothing' );
check( 'unchanged' === $A::apply( array( 'do' => 'toggle', 'id' => 'dddddddddddddddd' ) ), 'an unknown id changes nothing' );
check( 'unchanged' === $A::apply( array( 'do' => 'explode', 'id' => 'cccccccccccccccc' ) ), 'an unknown action changes nothing' );
check( 'deleted' === $A::apply( array( 'do' => 'delete', 'id' => 'cccccccccccccccc' ) ) && array() === hdf_stored(), 'deleted' );
check( empty( $GLOBALS['wpdb']->rows ), 'no enquiry rows touched' );

// --- The cap: at most MAX doors ------------------------------------------------------------------
hd_d4_reset();
$GLOBALS['hd_test_user_id'] = 7;
$many = array();
for ( $i = 0; $i < $F::MAX; $i++ ) { $many[ sprintf( '%016x', $i ) ] = array( 'name' => 'n', 'design' => array(), 'on' => true, 'created' => 'x', 'updated' => 'x', 'by' => 1, 'page' => '' ); }
update_option( 'hd_dd_featured_doors', $many, false );
$r = hdf_call( 'POST', '/d4/featured', hdf_body(), hdf_nonce() );
check( 409 === $r->get_status() && $F::MAX === count( hdf_stored() ), 'past ' . $F::MAX . ' doors a new one is refused' );

check( empty( $GLOBALS['hd_d4_php_errors'] ), 'no PHP warnings: ' . implode( '; ', $GLOBALS['hd_d4_php_errors'] ) );
hd_test_done( 'd4-featured' );
