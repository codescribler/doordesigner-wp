<?php
/**
 * The save scenarios save-characterisation.test.php records (not a test itself: run.php only
 * picks up *.test.php). Each scenario starts from a fresh site with an A/B test running, calls
 * the real route handlers and returns what anyone outside could see, with the random parts
 * (tokens, the experiment id, times, the temp folder) replaced by fixed markers.
 */

const HD_SC_PAGE = 'https://example.test/door-designer/';
const HD_SC_ARRIVAL = array( 'ref' => 'https://www.google.com/', 'utm' => '' );

function hd_sc_repo() { return new HD_DD_Repository(); }
function hd_sc_enquiry() { return new HD_DD_Enquiry( hd_sc_repo(), new HD_DD_Catalogue() ); }
function hd_sc_save() { $r = hd_sc_repo(); return new HD_DD_Save( $r, new HD_DD_Enquiry( $r, new HD_DD_Catalogue() ) ); }
function hd_sc_d4() { $r = hd_sc_repo(); return new HD_DD_D4( $r, new HD_DD_Enquiry( $r, new HD_DD_Catalogue() ) ); }

function hd_sc_visitor( $n ) { return str_repeat( dechex( $n % 16 ), 32 ); }
function hd_sc_ref( $n ) { return array( 'experimentId' => $GLOBALS['hd_sc_exp']['id'], 'visitorId' => hd_sc_visitor( $n ), 'arm' => 0 === $n % 2 ? 'control' : 'challenger' ); }
function hd_sc_effort( $changes = 4 ) { return array( 'changes' => $changes, 'seconds' => 95, 'parts' => array( 'colour', 'handle' ) ); }

function hd_sc_post( $route, array $body, $token = null ) {
	$r = hd_test_request( 'POST', '/hd-door-designer/v1/' . $route, $body );
	if ( null !== $token ) {
		$r->set_param( 'token', $token );
		$r->set_url_params( array( 'token' => $token ) );
	}
	return $r;
}
function hd_sc_get_design( $token ) {
	$r = hd_test_request( 'GET', '/hd-door-designer/v1/design/' . $token );
	$r->set_param( 'token', $token );
	return hd_sc_enquiry()->rest_get_design( $r );
}

// --- the route calls ---------------------------------------------------------------------------
function hd_sc_enquiry_submit( array $over = array() ) {
	return hd_sc_enquiry()->rest_submit( hd_sc_post( 'enquiry', $over + array(
		'name' => 'Jo Bloggs', 'email' => 'jo@example.com', 'telephone' => '', 'postcode' => 'al1 1aa', 'hd_hp' => '',
		'design' => hd_d4_design(), 'designName' => 'Front door', 'image' => hd_d4_png(), 'pageUrl' => HD_SC_PAGE,
		'experiment' => hd_sc_ref( 1 ), 'arrival' => HD_SC_ARRIVAL,
	) ) );
}
function hd_sc_save_new( array $over = array() ) {
	return hd_sc_save()->rest_save( hd_sc_post( 'save', $over + array(
		'email' => 'sam@example.com', 'hd_hp' => '', 'design' => hd_d4_design(), 'flow' => 'designer3', 'image' => hd_d4_png(),
		'pageUrl' => HD_SC_PAGE, 'experiment' => hd_sc_ref( 3 ), 'arrival' => HD_SC_ARRIVAL,
	) ) );
}
function hd_sc_token( $res ) { return is_wp_error( $res ) ? '' : $res->get_data()['token']; }
function hd_sc_update( $token, array $body ) { return hd_sc_save()->rest_update( hd_sc_post( 'save/' . $token, $body, $token ) ); }
function hd_sc_quote( $token, array $over = array() ) {
	return hd_sc_save()->rest_quote( hd_sc_post( 'save/' . $token . '/quote', $over + array( 'name' => 'Sam Smith', 'postcode' => 'sg1 2ab', 'telephone' => '07700 900123', 'pageUrl' => HD_SC_PAGE ), $token ) );
}
function hd_sc_callback( $token, array $over = array() ) {
	return hd_sc_save()->rest_callback( hd_sc_post( 'save/' . $token . '/callback', $over + array( 'name' => 'Sam Smith', 'telephone' => '07700 900123', 'pageUrl' => HD_SC_PAGE ), $token ) );
}
function hd_sc_lead( array $over = array() ) {
	return hd_sc_d4()->rest_lead( hd_sc_post( 'd4/lead', $over + array(
		'email' => 'nic@example.com', 'hd_hp' => '', 'design' => hd_d4_design(), 'image' => hd_d4_png(), 'pageUrl' => HD_SC_PAGE,
		'experiment' => hd_sc_ref( 5 ), 'effort' => hd_sc_effort(), 'arrival' => HD_SC_ARRIVAL,
	) ) );
}
function hd_sc_owner( $token ) { return array( 'token' => $token, 'k' => HD_DD_D4_Access::owner_key( 'nic@example.com' ) ); }
function hd_sc_add( $token, array $over = array() ) {
	return hd_sc_d4()->doors->rest_add( hd_sc_post( 'd4/door', $over + array(
		'auth' => hd_sc_owner( $token ), 'hd_hp' => '', 'design' => hd_d4_design( 'Lever Handle', 'Sage' ), 'image' => hd_d4_png(), 'pageUrl' => HD_SC_PAGE,
		'experiment' => hd_sc_ref( 7 ), 'effort' => hd_sc_effort( 2 ), 'arrival' => HD_SC_ARRIVAL,
	) ) );
}
function hd_sc_change( $token, array $body ) {
	return hd_sc_d4()->doors->rest_change( hd_sc_post( 'd4/door/' . $token, $body + array( 'auth' => hd_sc_owner( $token ) ), $token ) );
}

// --- recording ---------------------------------------------------------------------------------
/** The Designer 4 $wpdb, plus the one follow-up query a save makes (no earlier follow-ups). */
class HD_Test_SC_WPDB extends HD_Test_D4_WPDB {
	public function get_col( $q ) { return array(); }
}

function hd_sc_begin() {
	hd_d4_reset();
	$GLOBALS['wpdb'] = new HD_Test_SC_WPDB();
	$GLOBALS['hd_sc_exp'] = hd_exp_start( 0, 'designer3', 'designer4' );
	for ( $n = 1; $n <= 8; $n++ ) {
		$ref = hd_sc_ref( $n );
		hd_exp_expose( $ref + array( 'device' => 'phone' ) );
	}
	$GLOBALS['hd_sc_log'] = array();
	foreach ( array( 'hd_dd_design_saved', 'hd_dd_enquiry_submitted', 'hd_dd_callback_requested' ) as $hook ) {
		add_action( $hook, function ( $payload, $id ) use ( $hook ) {
			$GLOBALS['hd_sc_log'][] = array( 'hook' => $hook, 'id' => $id, 'afterMails' => count( $GLOBALS['hd_test_mail'] ), 'afterEvents' => count( $GLOBALS['wpdb']->events() ), 'payload' => $payload );
		}, 10, 2 );
	}
}

function hd_sc_reply( $res ) {
	if ( is_wp_error( $res ) ) {
		return array( 'error' => $res->get_error_code(), 'message' => $res->get_error_message(), 'data' => $res->get_error_data() );
	}
	return array( 'status' => $res->get_status(), 'data' => $res->get_data() );
}

function hd_sc_files() {
	$dir = wp_upload_dir()['basedir'] . '/hd-door-designer/enquiries';
	$out = is_dir( $dir ) ? array_map( 'basename', glob( $dir . '/*' ) ) : array();
	sort( $out );
	return $out;
}

/** $text with the random parts (tokens, the experiment id, times) replaced by fixed markers. */
function hd_sc_clean( $text, array $tokens ) {
	$text = strtr( $text, $tokens + array( $GLOBALS['hd_sc_exp']['id'] => '<exp>' ) );
	$text = preg_replace( '/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00/', '<iso-time>', $text );
	$text = preg_replace( '/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/', '<time>', $text );
	$text = preg_replace( '/HD-\d{4}-(\d{6})/', 'HD-YYYY-$1', $text );
	return preg_replace( '/"at\\\\?":\d{13}/', '"at":0', $text );
}

/** Everything a scenario left behind, with the random parts replaced. */
function hd_sc_snapshot( array $replies ) {
	global $wpdb;
	$tokens = array();
	foreach ( $wpdb->rows as $row ) {
		if ( ! empty( $row['token'] ) ) { $tokens[ $row['token'] ] = '<token' . $row['id'] . '>'; }
	}
	$tables = $wpdb->tables;
	foreach ( $tables as $name => $rows ) {
		foreach ( $rows as $i => $row ) {
			if ( isset( $row['token'] ) && preg_match( '/^[a-f0-9]{32}$/', (string) $row['token'] ) ) { $tables[ $name ][ $i ]['token'] = '<follow-up-token>'; }
			if ( isset( $row['body'] ) ) { $tables[ $name ][ $i ]['body'] = json_decode( hd_sc_clean( $row['body'], $tokens ), true ); }
		}
	}
	$mail = array_map( function ( $m ) use ( $tokens ) {
		$m['attachments'] = array_map( 'basename', (array) $m['attachments'] );
		$body             = hd_sc_clean( $m['message'], $tokens );
		$m['message']     = strlen( $body ) . ' bytes, md5 ' . md5( $body ); // the bodies are long; any change shows.
		return $m;
	}, $GLOBALS['hd_test_mail'] );
	$limits = array();
	foreach ( $GLOBALS['hd_test_transients'] as $key => $t ) {
		if ( is_array( $t['value'] ) && isset( $t['value']['n'] ) ) { $limits[ preg_replace( '/[a-f0-9]{32}$/', '<ip>', $key ) ] = $t['value']['n']; }
	}
	$snap = array(
		'replies'  => array_map( 'hd_sc_reply', $replies ),
		'rows'     => $wpdb->rows,
		'mail'     => $mail,
		'hooks'    => $GLOBALS['hd_sc_log'],
		'tables'   => $tables,
		'visitors' => array_values( $wpdb->visitors ),
		'limits'   => $limits,
		'files'    => hd_sc_files(),
		'cron'     => array_map( function ( $c ) { return $c['hook']; }, $GLOBALS['hd_test_cron_single'] ),
	);
	return json_decode( hd_sc_clean( json_encode( $snap, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ), $tokens ), true );
}

/** Run one scenario on a fresh site. $fn returns the replies it got. */
function hd_sc_record( $fn ) {
	hd_sc_begin();
	return hd_sc_snapshot( $fn() );
}

/** A $wpdb whose enquiry inserts fail, for the "could not save" replies. */
function hd_sc_break_inserts() {
	$old = $GLOBALS['wpdb'];
	$GLOBALS['wpdb'] = new class() extends HD_Test_SC_WPDB {
		public function insert( $table, $data, $format = null ) {
			return 'wp_hd_enquiries' === $table ? false : parent::insert( $table, $data, $format );
		}
	};
	foreach ( array( 'rows', 'tables', 'visitors', 'insert_id' ) as $key ) {
		$GLOBALS['wpdb']->$key = $old->$key;
	}
}

require __DIR__ . '/save-scenarios-list.php';
