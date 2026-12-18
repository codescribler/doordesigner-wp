<?php
/**
 * Characterisation of every save route, written against the code BEFORE saving was moved into
 * HD_DD_Design_Store. Each scenario records what anyone outside could see: the reply, the stored
 * rows (raw JSON, so payload key order counts), every email, every hook in order, the manager
 * queue, the follow-up tables and the A/B visitor rows. The record must match the golden file
 * tests/php/fixtures/save-characterisation.json exactly.
 * Run: php tests/php/save-characterisation.test.php
 * (Only when the behaviour is meant to change: `... --write` rewrites the golden file.)
 */
require __DIR__ . '/d4-helpers.php';
require __DIR__ . '/save-scenarios.php';

class HD_Analytics {
	public static function lead_source( $utm, $ref ) { return 'google'; }
}

$golden_file = __DIR__ . '/fixtures/save-characterisation.json';
$record      = hd_sc_record_all();
$json        = json_encode( $record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );

if ( in_array( '--write', $argv, true ) ) {
	if ( ! is_dir( dirname( $golden_file ) ) ) { mkdir( dirname( $golden_file ), 0777, true ); }
	file_put_contents( $golden_file, $json . "\n" );
	echo "wrote $golden_file\n";
}

$golden = is_file( $golden_file ) ? json_decode( file_get_contents( $golden_file ), true ) : null;
check( is_array( $golden ), 'the golden file exists' );
foreach ( is_array( $golden ) ? $golden : array() as $name => $want ) {
	$got = isset( $record[ $name ] ) ? $record[ $name ] : null;
	if ( $got !== $want ) {
		$a = explode( "\n", json_encode( $want, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) );
		$b = explode( "\n", json_encode( $got, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) );
		$at = 0;
		while ( $at < count( $a ) && isset( $b[ $at ] ) && $a[ $at ] === $b[ $at ] ) { $at++; }
		check( false, "scenario $name is unchanged (first difference at line $at: want " . ( isset( $a[ $at ] ) ? trim( $a[ $at ] ) : '(end)' ) . ' / got ' . ( isset( $b[ $at ] ) ? trim( $b[ $at ] ) : '(end)' ) . ')' );
	}
}
check( is_array( $golden ) && array_keys( $golden ) === array_keys( $record ), 'the same scenarios are recorded' );
// The parts that matter most, said out loud (the golden file holds them too).
function hd_sc_visitor_row( array $scenario, $n ) {
	foreach ( $scenario['visitors'] as $v ) {
		if ( hd_sc_visitor( $n ) === $v['visitor_id'] ) { return $v; }
	}
	return null;
}
function hd_sc_status( array $reply ) { return isset( $reply['status'] ) ? $reply['status'] : $reply['data']['status']; }
check( null === hd_sc_visitor_row( $record['save'], 3 )['converted_at'], 'a save is not an A/B conversion' );
check( null !== hd_sc_visitor_row( $record['save_quote'], 3 )['converted_at'], 'the price request after a save is' );
$cb = hd_sc_visitor_row( $record['save_callback'], 4 );
check( null === $cb['converted_at'] && ! empty( $cb['callback_at'] ), 'a call back is noted, and is not a conversion' );
check( null !== hd_sc_visitor_row( $record['d4_lead'], 5 )['converted_at'], 'a Designer 4 lead is a conversion' );
check( null !== hd_sc_visitor_row( $record['enquiry_plain'], 1 )['converted_at'] && null !== hd_sc_visitor_row( $record['enquiry_quote_form'], 2 )['converted_at'], 'an enquiry is a conversion' );
check( null === hd_sc_visitor_row( $record['d4_door_add'], 7 )['converted_at'], 'a door added after the lead is not another conversion' );
check( array( 429, 429, 429, 429 ) === array_map( 'hd_sc_status', array_slice( $record['shared_limit']['replies'], 0, 4 ) ), 'the 21st save, call back, lead or added door in the hour is refused' );
check( 200 === hd_sc_status( $record['shared_limit']['replies'][4] ), 'a price request is never limited' );
foreach ( array_slice( $record['old_links']['replies'], 0, 5 ) as $i => $reply ) {
	check( 200 === hd_sc_status( $reply ) && ! empty( $reply['data']['design'] ), "old link $i still opens its design" );
}
check( array( 'save', 'enquiry', 'callback', 'enquiry', 'enquiry' ) === array_map( function ( $r ) { return $r['data']['kind']; }, array_slice( $record['old_links']['replies'], 0, 5 ) ), 'and says what kind of record it is' );
check( true === $record['old_links']['replies'][5]['data']['owner'], 'an old My designs link (owner key) still opens' );
check( array() === $GLOBALS['hd_d4_php_errors'], 'no PHP notices (got ' . implode( '; ', $GLOBALS['hd_d4_php_errors'] ) . ')' );

hd_test_done( 'save-characterisation' );
