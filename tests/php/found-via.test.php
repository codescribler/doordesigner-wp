<?php
/**
 * Where the visitor came from travels with the lead: a label only, never the referrer itself,
 * and never at the cost of the lead.
 * Run: php tests/php/found-via.test.php
 * (`php tests/php/found-via.test.php alone` is the same site without the analytics plugin.)
 */
require __DIR__ . '/d4-helpers.php';

$alone = isset( $argv[1] ) && 'alone' === $argv[1];
if ( ! $alone ) {
	class HD_Analytics {
		public static $asked = array();
		public static $throws = false;
		public static function lead_source( $utm, $ref ) {
			self::$asked[] = array( $utm, $ref );
			if ( self::$throws ) { throw new Error( 'analytics is broken' ); }
			return 'google';
		}
	}
}

const ARRIVAL = array( 'ref' => 'https://www.google.com/search?q=secret', 'utm' => '' );
function fv_events() { return $GLOBALS['wpdb']->events(); }
function fv_payload( $i = 0 ) { return json_decode( $GLOBALS['wpdb']->rows[ $i ]['payload'], true ); }
function fv_classic( array $over = array() ) {
	$enq = new HD_DD_Enquiry( new HD_DD_Repository(), new HD_DD_Catalogue() );
	return $enq->rest_submit( hd_test_request( 'POST', '/hd-door-designer/v1/enquiry', $over + array(
		'form' => 'quote', 'hd_hp' => '', 'consent' => true, 'name' => 'Jo', 'email' => 'jo@example.com',
		'telephone' => '01234 567890', 'postcode' => 'AL1 1AA', 'design' => hd_d4_design(), 'pageUrl' => 'https://example.test/door-designer/',
	) ) );
}

if ( $alone ) {
	hd_d4_reset();
	check( ! is_wp_error( hd_d4_lead( array( 'arrival' => ARRIVAL ) ) ), 'no analytics plugin: the lead is saved' );
	check( ! isset( fv_payload()['foundVia'] ) && ! isset( fv_events()[0]['foundVia'] ), 'no analytics plugin: no source' );
	check( array() === $GLOBALS['hd_d4_php_errors'], 'no analytics plugin: no PHP notice' );
	hd_test_done( 'found-via.test.php (no analytics plugin)' );
	return;
}

// --- a Designer 4 lead ---------------------------------------------------------------------
hd_d4_reset();
$lead = hd_d4_lead( array( 'arrival' => ARRIVAL ) )->get_data();
check( 'google' === fv_payload()['foundVia'], 'the stored payload has the source' );
check( 'door_added' === fv_events()[0]['type'] && 'google' === fv_events()[0]['foundVia'], 'so does the event for the manager' );
check( array( '', ARRIVAL['ref'] ) === HD_Analytics::$asked[0], 'the analytics plugin was asked with utm, then referrer' );
check( false === strpos( json_encode( array( $GLOBALS['wpdb']->rows, fv_events() ) ), 'secret' ), 'the referrer itself is not kept anywhere' );

// --- a further door, and events that are not a new door ------------------------------------
$repo = new HD_DD_Repository();
$d4   = new HD_DD_D4( $repo, new HD_DD_Enquiry( $repo, new HD_DD_Catalogue() ) );
$auth = array( 'tokens' => array( $lead['token'] ) );
$d4->doors->rest_add( hd_test_request( 'POST', '/hd-door-designer/v1/d4/x', array( 'auth' => $auth, 'design' => hd_d4_design( 'Pull Handle', 'Sage' ), 'arrival' => ARRIVAL ) ) );
$events = fv_events();
check( 2 === count( $events ) && 'door_added' === $events[1]['type'] && 'google' === $events[1]['foundVia'] && 'google' === fv_payload( 1 )['foundVia'], 'an added door carries it too' );
hd_d4_lead( array( 'token' => $lead['token'], 'design' => hd_d4_design( 'Pull Handle', 'Black' ), 'arrival' => ARRIVAL ) );
$d4->details->rest_details( hd_test_request( 'POST', '/hd-door-designer/v1/d4/x', array( 'auth' => $auth, 'name' => 'Jo', 'postcode' => 'AL1 1AA', 'phone' => '01234 567890' ) ) );
$rest = array_slice( fv_events(), 2 );
check( array( 'door_changed', 'details' ) === array_column( $rest, 'type' ), 'a change and the details were queued' );
check( array() === array_column( $rest, 'foundVia' ), 'neither carries a source' );

// --- a Classic enquiry ----------------------------------------------------------------------
hd_d4_reset();
check( ! is_wp_error( fv_classic( array( 'arrival' => ARRIVAL ) ) ), 'the Classic enquiry is accepted' );
list( $owner, $customer ) = $GLOBALS['hd_test_mail'];
$blocks = explode( '— DESIGN —', $owner['message'] );
check( 1 === preg_match( '/^Found us via: google$/m', $blocks[0] ), 'the owner email says so beside the customer' );
check( false !== strpos( $blocks[1], '"foundVia": "google"' ), 'and in its JSON' );
check( false === stripos( $customer['message'], 'found us' ) && false === strpos( $customer['message'], 'foundVia' ), 'the customer email does not' );
check( false === strpos( $owner['message'], 'secret' ), 'the referrer is not emailed' );

// --- nothing usable was sent ------------------------------------------------------------------
foreach ( array( 'missing' => null, 'a string' => 'google', 'arrays' => array( 'ref' => array( 'x' ), 'utm' => array() ) ) as $what => $arrival ) {
	hd_d4_reset();
	check( ! is_wp_error( hd_d4_lead( null === $arrival ? array() : array( 'arrival' => $arrival ) ) ), "arrival $what: the lead is saved" );
	check( ! isset( fv_payload()['foundVia'] ) && ! isset( fv_events()[0]['foundVia'] ), "arrival $what: no source" );
	check( array() === $GLOBALS['hd_d4_php_errors'], "arrival $what: no PHP notice" );
	fv_classic( null === $arrival ? array() : array( 'arrival' => $arrival ) );
	$mails = array_filter( $GLOBALS['hd_test_mail'], function ( $m ) { return false !== strpos( $m['message'], 'Found us via' ); } );
	check( array() === $mails, "arrival $what: no line in the Classic email" );
}

// --- very long values are cut, and a broken analytics plugin costs nothing ----------------------
hd_d4_reset();
HD_Analytics::$asked = array();
hd_d4_lead( array( 'arrival' => array( 'ref' => str_repeat( 'r', 5000 ), 'utm' => str_repeat( 'u', 5000 ) ) ) );
check( array( 500, 500 ) === array_map( 'strlen', HD_Analytics::$asked[0] ), 'each value is cut to 500 characters' );
hd_d4_reset();
HD_Analytics::$throws = true;
check( ! is_wp_error( hd_d4_lead( array( 'arrival' => ARRIVAL ) ) ) && ! isset( fv_payload()['foundVia'] ), 'a broken analytics plugin: the lead is saved, with no source' );

passthru( escapeshellarg( PHP_BINARY ) . ' ' . escapeshellarg( __FILE__ ) . ' alone', $code );
check( 0 === $code, 'the same site without the analytics plugin passes' );
hd_test_done( 'found-via.test.php' );
