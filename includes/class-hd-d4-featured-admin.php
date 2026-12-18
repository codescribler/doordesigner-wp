<?php
/**
 * wp-admin -> Door Enquiries -> Featured doors: every featured door (class-hd-d4-featured.php)
 * with its link, and turn off / on, rename and delete. Doors are made in Designer 4 itself, by a
 * signed-in admin. Every action is a nonce-checked admin-post form that needs manage_options.
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

class HD_DD_D4_Featured_Admin {

	const PAGE   = 'hd-dd-featured';
	const CAP    = 'manage_options';
	const ACTION = 'hd_dd_featured';

	public function register() {
		add_action( 'admin_menu', array( $this, 'menu' ), 20 ); // after the parent menu exists.
		add_action( 'admin_post_' . self::ACTION, array( $this, 'handle' ) );
	}

	public function menu() {
		add_submenu_page( HD_DD_Admin::MENU_SLUG, __( 'Featured doors', 'hd-door-designer' ), __( 'Featured doors', 'hd-door-designer' ), self::CAP, self::PAGE, array( $this, 'render' ) );
	}

	// -------------------------------------------------------------------
	// Actions
	// -------------------------------------------------------------------
	/** True when the current user may change featured doors with this nonce. */
	public static function permitted( $nonce ) {
		return current_user_can( self::CAP ) && false !== wp_verify_nonce( (string) $nonce, self::ACTION );
	}

	/** admin-post handler: check, apply, back to the list with a result code. */
	public function handle() {
		$nonce = isset( $_POST['_wpnonce'] ) ? sanitize_text_field( wp_unslash( $_POST['_wpnonce'] ) ) : '';
		if ( ! self::permitted( $nonce ) ) {
			wp_die( esc_html__( 'Not allowed.', 'hd-door-designer' ) );
		}
		$code = self::apply( wp_unslash( $_POST ) ); // phpcs:ignore WordPress.Security.NonceVerification.Missing -- verified in permitted().
		wp_safe_redirect( add_query_arg( 'hd_dd_featured', rawurlencode( $code ), admin_url( 'admin.php?page=' . self::PAGE ) ) );
		exit;
	}

	/**
	 * Apply one posted action. Separate from handle() so it can be tested.
	 *
	 * @param array $post The (unslashed) form fields: do (toggle|rename|delete), id, name.
	 * @return string Result code for the notice: off, on, renamed, deleted or unchanged.
	 */
	public static function apply( array $post ) {
		$id  = isset( $post['id'] ) && is_string( $post['id'] ) ? $post['id'] : '';
		$rec = HD_DD_D4_Featured::get( $id );
		$do  = isset( $post['do'] ) ? sanitize_key( $post['do'] ) : '';
		if ( ! $rec ) {
			return 'unchanged';
		}
		$all = HD_DD_D4_Featured::all();
		if ( 'toggle' === $do ) {
			$all[ $id ]['on'] = empty( $rec['on'] );
			HD_DD_D4_Featured::save_all( $all );
			return $all[ $id ]['on'] ? 'on' : 'off';
		}
		if ( 'rename' === $do ) {
			$name = HD_DD_D4_Featured::clean_name( isset( $post['name'] ) ? $post['name'] : '' );
			if ( '' === $name ) {
				return 'unchanged';
			}
			$all[ $id ]['name'] = $name;
			HD_DD_D4_Featured::save_all( $all );
			return 'renamed';
		}
		if ( 'delete' === $do ) {
			unset( $all[ $id ] );
			HD_DD_D4_Featured::save_all( $all );
			return 'deleted';
		}
		return 'unchanged';
	}

	private static function notice( $code ) {
		$map = array(
			'off'     => __( 'Turned off. Its link now says the door is no longer available.', 'hd-door-designer' ),
			'on'      => __( 'Turned on. Its link opens the door again.', 'hd-door-designer' ),
			'renamed' => __( 'Renamed.', 'hd-door-designer' ),
			'deleted' => __( 'Deleted. Its link now says the door is no longer available.', 'hd-door-designer' ),
		);
		return isset( $map[ $code ] ) ? array( 'success', $map[ $code ] ) : array( 'warning', __( 'Nothing was changed.', 'hd-door-designer' ) );
	}

	// -------------------------------------------------------------------
	// Page
	// -------------------------------------------------------------------
	/** One admin-post form: the nonce, the action, the door and what to do. */
	private static function form_open( $id, $do, $extra = '' ) {
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline-flex;gap:4px;align-items:center;margin:0 6px 4px 0;"' . $extra . '>'; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- $extra is a fixed attribute.
		wp_nonce_field( self::ACTION );
		echo '<input type="hidden" name="action" value="' . esc_attr( self::ACTION ) . '"><input type="hidden" name="id" value="' . esc_attr( $id ) . '"><input type="hidden" name="do" value="' . esc_attr( $do ) . '">';
	}

	public function render() {
		if ( ! current_user_can( self::CAP ) ) {
			return;
		}
		$doors = HD_DD_D4_Featured::all();
		uasort( $doors, function ( $a, $b ) { return strcmp( (string) $b['created'], (string) $a['created'] ); } );
		$make  = add_query_arg( array( 'flow' => 'designer4', 'notrack' => '1' ), HD_DD_D4_Access::page_base( '' ) );
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Featured doors', 'hd-door-designer' ); ?></h1>
			<?php
			if ( isset( $_GET['hd_dd_featured'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only result flag.
				list( $type, $text ) = self::notice( sanitize_key( wp_unslash( $_GET['hd_dd_featured'] ) ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
				printf( '<div class="notice notice-%s is-dismissible"><p>%s</p></div>', esc_attr( $type ), esc_html( $text ) );
			}
			?>
			<p class="description" style="max-width:760px;">
				<?php esc_html_e( 'A featured door has its own link, to put under a photo. Anyone who opens it gets that door in Designer 4 as their own, to change and send. Your original never changes.', 'hd-door-designer' ); ?>
			</p>
			<p><a class="button button-primary" href="<?php echo esc_url( $make ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Make a featured door in Designer 4', 'hd-door-designer' ); ?></a></p>
			<?php if ( ! $doors ) : ?>
				<p><?php esc_html_e( 'No featured doors yet. Open Designer 4 with the button above while signed in, design the door (it needs a handle), then use the "Save as a featured door" box under it. The link appears there and in this list.', 'hd-door-designer' ); ?></p>
			<?php else : ?>
				<table class="widefat striped" style="max-width:1100px;">
					<thead><tr>
						<th><?php esc_html_e( 'Name', 'hd-door-designer' ); ?></th>
						<th><?php esc_html_e( 'Door', 'hd-door-designer' ); ?></th>
						<th><?php esc_html_e( 'Link', 'hd-door-designer' ); ?></th>
						<th><?php esc_html_e( 'Made', 'hd-door-designer' ); ?></th>
						<th><?php esc_html_e( 'Status', 'hd-door-designer' ); ?></th>
						<th><?php esc_html_e( 'Actions', 'hd-door-designer' ); ?></th>
					</tr></thead>
					<tbody>
						<?php foreach ( $doors as $id => $d ) : $this->row( (string) $id, $d ); endforeach; ?>
					</tbody>
				</table>
				<script>
				document.addEventListener('click', function (e) {
					var b = e.target.closest && e.target.closest('[data-hd-copy]');
					if (!b) { return; }
					var input = document.getElementById(b.getAttribute('data-hd-copy'));
					function done() { b.textContent = <?php echo wp_json_encode( __( 'Copied', 'hd-door-designer' ) ); ?>; }
					if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(input.value).then(done, function () { input.select(); }); }
					else { input.select(); try { document.execCommand('copy'); done(); } catch (x) {} }
				});
				</script>
			<?php endif; ?>
		</div>
		<?php
	}

	private function row( $id, array $d ) {
		$url    = HD_DD_D4_Featured::url( $id, isset( $d['page'] ) ? $d['page'] : '' );
		$design = isset( $d['design'] ) && is_array( $d['design'] ) ? $d['design'] : array();
		$type   = isset( $design['Door Type']['label'] ) ? trim( (string) $design['Door Type']['label'] ) : '';
		$on     = ! empty( $d['on'] );
		$field  = 'hd-dd-featured-' . $id;
		?>
		<tr>
			<td>
				<?php self::form_open( $id, 'rename' ); ?>
					<label class="screen-reader-text" for="<?php echo esc_attr( $field ); ?>-name"><?php esc_html_e( 'Name', 'hd-door-designer' ); ?></label>
					<input type="text" id="<?php echo esc_attr( $field ); ?>-name" name="name" value="<?php echo esc_attr( $d['name'] ); ?>" maxlength="80" class="regular-text" style="width:15em;">
					<button type="submit" class="button button-small"><?php esc_html_e( 'Rename', 'hd-door-designer' ); ?></button>
				</form>
			</td>
			<td><?php echo esc_html( HD_DD_Enquiry::default_design_name( $design ) ); ?><?php echo '' !== $type ? '<br><small>' . esc_html( $type ) . '</small>' : ''; ?></td>
			<td>
				<input type="text" readonly id="<?php echo esc_attr( $field ); ?>" value="<?php echo esc_attr( $url ); ?>" class="code" style="width:22em;max-width:100%;" onfocus="this.select()" aria-label="<?php esc_attr_e( 'Link', 'hd-door-designer' ); ?>">
				<br><button type="button" class="button button-small" data-hd-copy="<?php echo esc_attr( $field ); ?>"><?php esc_html_e( 'Copy', 'hd-door-designer' ); ?></button>
				<a class="button button-small" href="<?php echo esc_url( $url ); ?>" target="_blank" rel="noopener"><?php esc_html_e( 'Open', 'hd-door-designer' ); ?></a>
			</td>
			<td><?php echo esc_html( isset( $d['created'] ) ? (string) $d['created'] : '' ); ?></td>
			<td><?php echo $on ? '<strong style="color:#1a6b34;">' . esc_html__( 'On', 'hd-door-designer' ) . '</strong>' : '<span style="color:#8a2a1f;">' . esc_html__( 'Off', 'hd-door-designer' ) . '</span>'; ?></td>
			<td>
				<?php self::form_open( $id, 'toggle' ); ?>
					<button type="submit" class="button button-small"><?php echo $on ? esc_html__( 'Turn off', 'hd-door-designer' ) : esc_html__( 'Turn on', 'hd-door-designer' ); ?></button>
				</form>
				<?php self::form_open( $id, 'delete', ' onsubmit="return confirm(' . esc_attr( wp_json_encode( __( 'Delete this featured door? Its link will stop working. This cannot be undone.', 'hd-door-designer' ) ) ) . ');"' ); ?>
					<button type="submit" class="button button-small button-link-delete"><?php esc_html_e( 'Delete', 'hd-door-designer' ); ?></button>
				</form>
			</td>
		</tr>
		<?php
	}
}
