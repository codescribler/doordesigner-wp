<?php
/**
 * Where the visitor first came from ("google"), for the lead they are sending. The browser hands
 * over what the site's analytics plugin remembered; that plugin turns it into a label. Only the
 * label is kept, never the referrer. Any trouble at all means "unknown": a lead is never lost
 * over its source.
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_Found_Via {

	const MAX_LENGTH = 500;

	/** The label for a request's `arrival` {ref, utm}, or '' when unknown. */
	public static function from_request( array $p ) {
		$arrival = isset( $p['arrival'] ) ? $p['arrival'] : null;
		if ( ! is_array( $arrival ) || ! method_exists( 'HD_Analytics', 'lead_source' ) ) {
			return '';
		}
		$text = array();
		foreach ( array( 'utm', 'ref' ) as $key ) {
			if ( ! isset( $arrival[ $key ] ) || ! is_string( $arrival[ $key ] ) ) {
				return '';
			}
			$text[] = substr( $arrival[ $key ], 0, self::MAX_LENGTH );
		}
		try {
			return sanitize_text_field( (string) HD_Analytics::lead_source( $text[0], $text[1] ) );
		} catch ( \Throwable $e ) {
			return '';
		}
	}

	/** The payload with `foundVia` added when it is known. */
	public static function add_to( array $payload, array $p ) {
		$source = self::from_request( $p );
		if ( '' !== $source ) {
			$payload['foundVia'] = $source;
		}
		return $payload;
	}
}
