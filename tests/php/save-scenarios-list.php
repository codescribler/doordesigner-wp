<?php
/**
 * The scenarios themselves (see save-scenarios.php). Each returns the replies it got.
 */

function hd_sc_record_all() {
	$s = array();

	// --- /enquiry ---------------------------------------------------------------------------------
	$s['enquiry_plain'] = hd_sc_record( function () { return array( hd_sc_enquiry_submit() ); } );
	$s['enquiry_quote_form'] = hd_sc_record( function () {
		return array( hd_sc_enquiry_submit( array( 'form' => 'quote', 'consent' => true, 'telephone' => '01234 567890', 'hd_hp' => 'autofill', 'experiment' => hd_sc_ref( 2 ) ) ) );
	} );
	$s['enquiry_errors'] = hd_sc_record( function () {
		$out   = array();
		$out[] = hd_sc_enquiry_submit( array( 'form' => 'quote' ) );
		$out[] = hd_sc_enquiry_submit( array( 'form' => 'quote', 'consent' => true, 'name' => '', 'email' => 'nope', 'postcode' => 'x' ) );
		$out[] = hd_sc_enquiry_submit( array( 'design' => array() ) );
		hd_sc_break_inserts();
		$out[] = hd_sc_enquiry_submit();
		return $out;
	} );

	// --- /save and what follows it ---------------------------------------------------------------
	$s['save'] = hd_sc_record( function () { return array( hd_sc_save_new() ); } );
	$s['save_flagged_swipe'] = hd_sc_record( function () {
		return array( hd_sc_save_new( array( 'hd_hp' => 'autofill', 'flow' => 'swipe', 'image' => '', 'experiment' => null ) ) );
	} );
	$s['save_update'] = hd_sc_record( function () {
		$t = hd_sc_token( hd_sc_save_new() );
		return array(
			hd_sc_update( $t, array( 'design' => hd_d4_design( 'Pull Handle', 'Rich Red' ), 'image' => hd_d4_png() ) ),
			hd_sc_update( $t, array( 'design' => hd_d4_design( 'Pull Handle', 'Rich Red' ) ) ),
		);
	} );
	$s['save_quote'] = hd_sc_record( function () {
		$t = hd_sc_token( hd_sc_save_new() );
		return array( hd_sc_quote( $t ), hd_sc_quote( $t, array( 'name' => 'Someone Else' ) ) );
	} );
	$s['save_callback'] = hd_sc_record( function () {
		$t = hd_sc_token( hd_sc_save_new( array( 'experiment' => hd_sc_ref( 4 ) ) ) );
		return array( hd_sc_callback( $t ), hd_sc_quote( $t ) );
	} );
	$s['save_errors'] = hd_sc_record( function () {
		$out   = array();
		$out[] = hd_sc_save_new( array( 'email' => 'not-an-email' ) );
		$out[] = hd_sc_save_new( array( 'design' => array() ) );
		$t     = hd_sc_token( hd_sc_save_new() );
		$out[] = hd_sc_update( 'unknowntoken12', array( 'design' => hd_d4_design() ) );
		$out[] = hd_sc_update( $t, array( 'design' => array() ) );
		$out[] = hd_sc_quote( 'unknowntoken12' );
		$out[] = hd_sc_quote( $t, array( 'name' => '', 'postcode' => 'nope' ) );
		$out[] = hd_sc_callback( 'unknowntoken12' );
		$out[] = hd_sc_callback( $t, array( 'name' => '', 'telephone' => '' ) );
		$out[] = hd_sc_quote( $t );
		$out[] = hd_sc_update( $t, array( 'design' => hd_d4_design() ) );
		$out[] = hd_sc_callback( $t );
		update_option( 'hd_dd_db_version', '3' );
		$out[] = hd_sc_save_new();
		update_option( 'hd_dd_db_version', HD_DD_Repository::DB_VERSION );
		hd_sc_break_inserts();
		$out[] = hd_sc_save_new();
		return $out;
	} );

	// --- Designer 4 ----------------------------------------------------------------------------
	$s['d4_lead'] = hd_sc_record( function () { return array( hd_sc_lead() ); } );
	$s['d4_lead_flagged'] = hd_sc_record( function () {
		$t = hd_sc_token( hd_sc_lead() );
		return array( hd_sc_lead( array( 'hd_hp' => 'autofill', 'token' => $t, 'effort' => null, 'arrival' => null, 'image' => '' ) ) );
	} );
	$s['d4_lead_changed'] = hd_sc_record( function () {
		$t = hd_sc_token( hd_sc_lead() );
		return array( hd_sc_lead( array( 'token' => $t, 'design' => hd_d4_design( 'Pull Handle', 'Sage' ), 'effort' => hd_sc_effort( 9 ) ) ) );
	} );
	$s['d4_door_add'] = hd_sc_record( function () {
		$t = hd_sc_token( hd_sc_lead() );
		return array( hd_sc_add( $t ), hd_sc_add( $t, array( 'image' => '', 'hd_hp' => 'autofill', 'effort' => null, 'experiment' => null, 'arrival' => null ) ) );
	} );
	$s['d4_door_change'] = hd_sc_record( function () {
		$t     = hd_sc_token( hd_sc_lead() );
		$frame = hd_d4_design() + array( 'Frame Design' => array( 'label' => 'Sidelight Left', 'id' => 41 ), 'Sidelight Type' => array( 'label' => 'Left', 'id' => 5 ), 'Sidelight Glass' => array( 'label' => 'Obscure', 'id' => 6 ) );
		return array(
			hd_sc_change( $t, array( 'design' => $frame, 'doorway' => 'picked', 'image' => hd_d4_png(), 'effort' => hd_sc_effort( 6 ) ) ),
			hd_sc_change( $t, array( 'design' => hd_d4_design( 'Pull Handle', 'Sage' ) ) ),
			hd_sc_change( $t, array() ),
		);
	} );
	$s['d4_details_remove'] = hd_sc_record( function () {
		$t  = hd_sc_token( hd_sc_lead() );
		$d4 = hd_sc_d4();
		return array(
			$d4->details->rest_details( hd_sc_post( 'd4/details', array( 'auth' => hd_sc_owner( $t ), 'name' => 'Nic', 'telephone' => '01234 567890', 'postcode' => 'al1 1aa' ) ) ),
			$d4->doors->rest_remove( hd_sc_post( 'd4/door/' . $t . '/remove', array( 'auth' => hd_sc_owner( $t ) ), $t ) ),
		);
	} );
	$s['d4_errors'] = hd_sc_record( function () {
		$out   = array();
		$out[] = hd_sc_lead( array( 'email' => 'nope' ) );
		$out[] = hd_sc_lead( array( 'design' => array() ) );
		$out[] = hd_sc_lead( array( 'design' => hd_d4_design( 'No handle' ) ) );
		$t     = hd_sc_token( hd_sc_lead() );
		$out[] = hd_sc_add( $t, array( 'design' => hd_d4_design( null ) ) );
		$out[] = hd_sc_add( 'nottheirs123', array( 'auth' => array( 'token' => $t, 'k' => 'wrong' ) ) );
		update_option( 'hd_dd_db_version', '4' );
		$out[] = hd_sc_lead();
		update_option( 'hd_dd_db_version', HD_DD_Repository::DB_VERSION );
		hd_sc_break_inserts();
		$out[] = hd_sc_lead();
		return $out;
	} );

	// --- links already in customers' inboxes ---------------------------------------------------
	$s['old_links'] = hd_sc_record( function () {
		global $wpdb;
		$save = hd_sc_token( hd_sc_save_new() );
		$enq  = hd_sc_token( hd_sc_enquiry_submit() );
		$cb   = hd_sc_token( hd_sc_save_new( array( 'flow' => 'swipe2' ) ) );
		hd_sc_callback( $cb );
		$lead = hd_sc_token( hd_sc_lead() );
		// A row from before the kind and flow columns existed.
		$wpdb->rows[] = array( 'id' => 99, 'reference' => 'HD-2025-000099', 'token' => 'oldtoken0000000099', 'customer_email' => 'old@example.com', 'design' => json_encode( hd_d4_design() ), 'payload' => '{}' );
		return array(
			hd_sc_get_design( $save ), hd_sc_get_design( $enq ), hd_sc_get_design( $cb ), hd_sc_get_design( $lead ), hd_sc_get_design( 'oldtoken0000000099' ),
			hd_sc_d4()->doors->rest_designs( hd_sc_post( 'd4/designs', array( 'auth' => hd_sc_owner( $lead ) ) ) ),
			hd_sc_d4()->doors->rest_designs( hd_sc_post( 'd4/designs', array( 'auth' => array( 'tokens' => array( $lead ) ) ) ) ),
		);
	} );

	// --- the hourly limit is shared by /save, the call back, d4/lead and d4/door ------------------
	$s['shared_limit'] = hd_sc_record( function () {
		$a = hd_sc_token( hd_sc_save_new() );
		$b = hd_sc_token( hd_sc_save_new() );
		hd_sc_callback( $a );
		$t = hd_sc_token( hd_sc_lead() );
		hd_sc_add( $t );
		for ( $i = 0; $i < 15; $i++ ) { hd_sc_save_new( array( 'image' => '' ) ); }
		$GLOBALS['hd_test_mail'] = array();
		return array( hd_sc_save_new(), hd_sc_callback( $b ), hd_sc_lead(), hd_sc_add( $t ), hd_sc_quote( $b ) );
	} );

	return $s;
}
