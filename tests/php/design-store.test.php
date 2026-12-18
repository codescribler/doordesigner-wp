<?php
/**
 * HD_DD_Design_Store, the one place a design is written, on its own; and a made-up designer
 * ("designer5", added through the hd_dd_flows filter) saving to the same place without any save
 * code of its own, both ways: save first then price, and the email is the lead.
 * Run: php tests/php/design-store.test.php
 */
require __DIR__ . '/d4-helpers.php';

/** The Designer 4 $wpdb, plus the one follow-up query a save makes (no earlier follow-ups). */
class HD_Test_DS_WPDB extends HD_Test_D4_WPDB {
	public function get_col( $q ) { return array(); }
}
function ds_reset() { hd_d4_reset(); $GLOBALS['wpdb'] = new HD_Test_DS_WPDB(); }
function ds_store() { $r = new HD_DD_Repository(); return new HD_DD_Design_Store( $r, new HD_DD_Enquiry( $r, new HD_DD_Catalogue() ) ); }
function ds_save() { $r = new HD_DD_Repository(); return new HD_DD_Save( $r, new HD_DD_Enquiry( $r, new HD_DD_Catalogue() ) ); }
function ds_post( $route, array $body, $token = null ) {
	$r = hd_test_request( 'POST', '/hd-door-designer/v1/' . $route, $body );
	if ( null !== $token ) { $r->set_param( 'token', $token ); $r->set_url_params( array( 'token' => $token ) ); }
	return $r;
}
function ds_row( $i = 0 ) { return (object) $GLOBALS['wpdb']->rows[ $i ]; }
function ds_payload( $i = 0 ) { return json_decode( $GLOBALS['wpdb']->rows[ $i ]['payload'], true ); }
function ds_add_designer5() {
	add_filter( 'hd_dd_flows', function ( $flows ) { return $flows + array( 'designer5' => 'Designer 5' ); } );
}
function ds_new( array $row = array(), array $p = array(), array $o = array() ) {
	return ds_store()->create( $row + array( 'email' => 'jo@example.com', 'design' => hd_d4_design(), 'design_name' => 'Etna in French Navy', 'kind' => 'save', 'flow' => 'swipe2', 'flagged' => false ), $p, $o );
}

// --- reading the request ------------------------------------------------------------------------
ds_reset();
$s = ds_store();
check( 'jo@example.com' === $s->email_from( array( 'email' => '  jo@example.com ' ) ), 'an email is trimmed' );
$bad = $s->email_from( array( 'email' => array( 'x' ) ) );
check( is_wp_error( $bad ) && 'hd_dd_validation' === $bad->get_error_code() && isset( $bad->get_error_data()['fields']['email'] ), 'a bad email is the validation error, by name' );
check( is_wp_error( $s->design_from( array() ) ) && 'hd_dd_no_design' === $s->design_from( array( 'design' => 'x' ) )->get_error_code(), 'no design is the no-design error' );
check( 'Etna' === $s->design_from( array( 'design' => hd_d4_design() ) )['Door Design']['label'], 'a design is resolved' );
check( $s->flagged( array( 'hd_hp' => 'x' ) ) && ! $s->flagged( array( 'hd_hp' => '' ) ) && ! $s->flagged( array() ), 'the honeypot flag' );
check( 80 === strlen( $s->design_name( array( 'Door Design' => array( 'label' => str_repeat( 'a', 120 ) ) ) ) ), 'a design name is at most 80 characters' );

// --- create: the row, the picture and the payload, in order ---------------------------------------
ds_reset();
$saved = ds_new( array( 'flagged' => true ), array( 'image' => hd_d4_png(), 'experiment' => array( 'experimentId' => 'exp_20261201_abcdef', 'visitorId' => str_repeat( 'a', 32 ), 'arm' => 'control' ) ), array( 'kind_on_payload' => true ) );
check( ! is_wp_error( $saved ) && $saved['token'] && $saved['reference'] && $saved['image'], 'create gives the id, reference, token, payload and picture' );
check( 'save' === ds_row()->kind && 'swipe2' === ds_row()->flow && 'flagged' === ds_row()->status && 'jo@example.com' === ds_row()->customer_email, 'the row has its kind, flow, flag and email' );
check( array( 'reference', 'designName', 'submittedAt', 'customer', 'design', 'derived', 'kind', 'image', 'flags', 'experiment' ) === array_keys( ds_payload() ), 'the payload keys come in the agreed order (got ' . implode( ',', array_keys( ds_payload() ) ) . ')' );
check( ds_payload() === $saved['payload'], 'and it is the payload stored' );
ds_reset();
$saved = ds_new( array( 'kind' => 'enquiry', 'flow' => 'designer4' ), array(), array( 'kind_on_payload' => true, 'flow_on_payload' => true, 'before_image' => array( 'pageUrl' => 'p' ), 'image_always' => true, 'before_experiment' => array( 'effort' => 'e' ), 'found_via' => true ) );
check( array( 'reference', 'designName', 'submittedAt', 'customer', 'design', 'derived', 'kind', 'flow', 'pageUrl', 'image', 'effort' ) === array_keys( $saved['payload'] ) && '' === $saved['payload']['image'], 'a lead-flow door: flow and pageUrl before the picture (blank when none), extras before the arm' );
ds_reset();
$saved = ds_new( array( 'kind' => 'enquiry', 'flow' => '', 'customer' => array( 'name' => 'Jo', 'telephone' => '01234', 'postcode' => 'AL1 1AA' ) ) );
check( ! isset( $saved['payload']['kind'] ) && 'Jo' === $saved['payload']['customer']['name'] && 'Jo' === ds_row()->customer_name && 'AL1 1AA' === ds_row()->customer_postcode, 'an enquiry carries the customer, and no kind on its payload' );
$GLOBALS['wpdb'] = new class() extends HD_Test_DS_WPDB { public function insert( $t, $d, $f = null ) { return 'wp_hd_enquiries' === $t ? false : parent::insert( $t, $d, $f ); } };
$err = ds_new();
check( is_wp_error( $err ) && 'Sorry, we could not save your design. Please try again.' === $err->get_error_message() && 500 === $err->get_error_data()['status'], 'a failed insert is the "could not save your design" 500' );
$err = ds_new( array(), array(), array( 'failed' => new WP_Error( 'x', 'mine' ) ) );
check( 'mine' === $err->get_error_message(), 'or the route\'s own error' );

// --- the shared hourly limit --------------------------------------------------------------------------
ds_reset();
$s  = ds_store();
$ok = 0;
for ( $i = 0; $i < 25; $i++ ) { $ok += $s->within_limit() ? 1 : 0; }
check( HD_DD_Design_Store::SAVE_LIMIT === $ok && 20 === $ok, 'twenty stored requests an hour per IP' );
check( HD_DD_Save::SAVE_LIMIT === HD_DD_Design_Store::SAVE_LIMIT && HD_DD_Save::SAVE_WINDOW === HD_DD_Design_Store::SAVE_WINDOW, 'HD_DD_Save still names the limit' );
check( ! ds_store()->within_limit(), 'the count is shared, whoever asks' );

// --- change, claim and the flow on the payload ---------------------------------------------------------
ds_reset();
$s     = ds_store();
$saved = ds_new();
$done  = $s->change_design( ds_row(), hd_d4_design( 'Pull Handle', 'Sage' ), array( 'image' => hd_d4_png() ), 'save' );
check( ! is_wp_error( $done ) && 'Etna in Sage' === ds_row()->design_name && false !== strpos( ds_payload()['image'], '.png' ), 'change_design writes the design, its name and the picture' );
$done = $s->change_design( ds_row(), hd_d4_design( 'Pull Handle', 'Black' ), array(), 'save', array( 'name' => 'Kept', 'extras' => function ( $p ) { $p['x'] = 1; return $p; } ) );
check( 'Kept' === ds_row()->design_name && 1 === ds_payload()['x'], 'a kept name, and the designer\'s own keys' );
$first  = $s->claim( ds_row(), 'callback', array( 'name' => 'Jo', 'telephone' => '0123', 'postcode' => '' ), array( 'customer_name' => 'Jo', 'customer_phone' => '0123' ) );
$second = $s->claim( ds_row(), 'enquiry', array( 'name' => 'Al', 'telephone' => '', 'postcode' => '' ), array( 'customer_name' => 'Al' ) );
check( 1 === $first['claimed'] && 0 === $second['claimed'] && 'callback' === ds_row()->kind && 'Jo' === ds_row()->customer_name, 'a save is claimed once' );
check( 'callback' === $first['payload']['kind'] && ! isset( $first['payload']['flow'] ) && 'jo@example.com' === $first['payload']['customer']['email'], 'the claimed payload has the kind and customer; swipe2 has no flow on it' );
check( 'designer3' === $s->with_flow( array(), (object) array( 'flow' => 'designer3' ) )['flow'] && array() === $s->with_flow( array(), (object) array( 'flow' => 'classic' ) ), 'Designer 3 and 4 put their flow on the payload by default' );
check( 1 === count( $s->attachments( ds_row()->reference ) ) && array() === $s->attachments( 'HD-0000-000000' ), 'the stored picture is the attachment' );

// --- designer5, added through hd_dd_flows, saves first and asks for a price later ---------------------
ds_reset();
ds_add_designer5();
add_filter( 'hd_dd_flow_on_payload', function ( $flows ) { $flows[] = 'designer5'; return $flows; } );
$conversions = 0;
add_action( 'hd_dd_enquiry_submitted', function () use ( &$conversions ) { $conversions++; }, 10, 2 );
$res = ds_save()->rest_save( ds_post( 'save', array( 'email' => 'jo@example.com', 'design' => hd_d4_design(), 'flow' => 'designer5', 'pageUrl' => 'https://example.test/door-designer/' ) ) );
check( 201 === $res->get_status() && 'designer5' === ds_row()->flow && 'save' === ds_row()->kind, 'a designer5 save is stored with its flow, as a save' );
check( 2 === count( $GLOBALS['hd_test_mail'] ) && 0 === $conversions, 'the saver and the business are emailed; not a conversion' );
$token = $res->get_data()['token'];
ds_save()->rest_quote( ds_post( 'save/' . $token . '/quote', array( 'name' => 'Jo', 'postcode' => 'AL1 1AA' ), $token ) );
check( 'enquiry' === ds_row()->kind && 'designer5' === ds_payload()['flow'] && 1 === $conversions, 'its price request is the lead, with its flow on the payload when hd_dd_flow_on_payload names it' );
ds_reset();
$res = ds_save()->rest_save( ds_post( 'save', array( 'email' => 'jo@example.com', 'design' => hd_d4_design(), 'flow' => 'designer5' ) ) );
check( '' === ds_row()->flow, 'without the hd_dd_flows filter the flow is unknown, as before' );

// --- designer5 as a lead flow: the email is the lead, then My designs -----------------------------------
ds_reset();
ds_add_designer5();
$res = hd_d4_lead( array( 'flow' => 'designer5' ) );
check( 'designer4' === ds_row()->flow, 'd4/lead stores designer4 for a flow that is not a lead flow' );
add_filter( 'hd_dd_lead_flows', function ( $flows ) { $flows[] = 'designer5'; return $flows; } );
$res = hd_d4_lead( array( 'flow' => 'designer5', 'email' => 'nic@example.com' ) );
check( 200 === $res->get_status() && 'designer5' === ds_row( 1 )->flow && 'designer5' === ds_payload( 1 )['flow'], 'a lead flow named by the request is stored, and on the payload' );
$d4    = new HD_DD_D4( new HD_DD_Repository(), new HD_DD_Enquiry( new HD_DD_Repository(), new HD_DD_Catalogue() ) );
$token = $res->get_data()['token'];
$list  = $d4->doors->rest_designs( ds_post( 'd4/designs', array( 'auth' => array( 'token' => $token, 'k' => HD_DD_D4_Access::owner_key( 'nic@example.com' ) ) ) ) );
check( ! is_wp_error( $list ) && 1 === count( $list->get_data()['doors'] ) && $token === $list->get_data()['doors'][0]['token'], 'its My designs link lists its doors' );
$again = hd_d4_lead( array( 'flow' => 'designer5', 'email' => 'nic@example.com', 'token' => $token, 'design' => hd_d4_design( 'Pull Handle', 'Sage' ) ) );
check( 2 === count( $GLOBALS['wpdb']->rows ) && 'Etna in Sage' === ds_row( 1 )->design_name, 'sending it again changes the same door' );
$add = $d4->doors->rest_add( ds_post( 'd4/door', array( 'auth' => array( 'token' => $token, 'k' => HD_DD_D4_Access::owner_key( 'nic@example.com' ) ), 'design' => hd_d4_design() ) ) );
check( 200 === $add->get_status() && 'designer5' === ds_row( 2 )->flow, 'a door added from its My designs keeps its flow' );
check( array( 'designer4', 'designer5' ) === HD_DD_D4::lead_flows() && HD_DD_D4::is_lead_flow( 'designer5' ) && ! HD_DD_D4::is_lead_flow( 'designer3' ), 'lead_flows reads the filter' );

check( array() === $GLOBALS['hd_d4_php_errors'], 'no PHP notices (got ' . implode( '; ', $GLOBALS['hd_d4_php_errors'] ) . ')' );
hd_test_done( 'design-store' );
