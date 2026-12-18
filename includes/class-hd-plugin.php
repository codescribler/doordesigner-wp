<?php
/**
 * Main orchestrator. Instantiates each module and lets it register its own hooks.
 * Kept deliberately thin — modules own their behaviour.
 *
 * @package HD_Door_Designer
 */

defined( 'ABSPATH' ) || exit;

final class HD_DD_Plugin {

	/** @var HD_DD_Plugin|null */
	private static $instance = null;

	/** @var HD_DD_Catalogue */
	public $catalogue;

	/** @var HD_DD_Repository */
	public $repository;

	/** @var HD_DD_Shortcode */
	public $shortcode;

	/** @var HD_DD_Assets */
	public $assets;

	/** @var HD_DD_Image_Proxy */
	public $image_proxy;

	/** @var HD_DD_Enquiry */
	public $enquiry;

	/** @var HD_DD_Design_Store The one place a design is written; every designer's routes share it. */
	public $store;

	/** @var HD_DD_Save */
	public $save;

	/** @var HD_DD_D4 */
	public $d4;

	/** @var HD_DD_D4_Featured Featured doors: an admin's door under a ?featured= link. */
	public $featured;

	/** @var HD_DD_D4_Featured_Admin */
	public $featured_admin;

	/** @var HD_DD_Admin */
	public $admin;

	/** @var HD_DD_Updater */
	public $updater;

	/** @var HD_DD_Failure_Log */
	public $failure_log;

	/** @var HD_DD_Experiments */
	public $experiments;

	/** @var HD_DD_Experiment_Tracking */
	private $experiment_tracking;

	/** @var HD_DD_Follow_Up */
	private $follow_up;

	/** @var HD_DD_Follow_Up_Page */
	private $follow_up_page;

	/** @var HD_DD_Experiments_Admin */
	public $experiments_admin;

	/**
	 * Singleton accessor (also the plugins_loaded callback).
	 *
	 * @return HD_DD_Plugin
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	private function __construct() {
		load_plugin_textdomain( 'hd-door-designer', false, dirname( HD_DD_BASENAME ) . '/languages' );

		// Apply pending DB migrations after a plugin update (activation hook only fires on
		// activate). Cheap no-op once the stored schema version matches.
		HD_DD_Repository::maybe_upgrade();
		HD_DD_Experiments::maybe_upgrade();
		HD_DD_Follow_Up::maybe_upgrade();
		HD_DD_Manager_Queue::maybe_upgrade();

		$this->repository  = new HD_DD_Repository();
		$this->catalogue   = new HD_DD_Catalogue();
		$this->image_proxy = new HD_DD_Image_Proxy( $this->catalogue );
		$this->assets      = new HD_DD_Assets( $this->catalogue );
		$this->shortcode  = new HD_DD_Shortcode( $this->assets );
		$this->enquiry    = new HD_DD_Enquiry( $this->repository, $this->catalogue );
		$this->store      = new HD_DD_Design_Store( $this->repository, $this->enquiry );
		$this->enquiry->use_store( $this->store );
		$this->save       = new HD_DD_Save( $this->repository, $this->enquiry, $this->store );
		$this->d4         = new HD_DD_D4( $this->repository, $this->enquiry, $this->store );
		$this->featured   = new HD_DD_D4_Featured( $this->d4 );
		$this->featured_admin = new HD_DD_D4_Featured_Admin();
		$this->admin      = new HD_DD_Admin( $this->repository );
		$this->updater    = new HD_DD_Updater();
		$this->failure_log = new HD_DD_Failure_Log( $this->repository );
		$this->experiments = new HD_DD_Experiments();
		$this->experiments_admin = new HD_DD_Experiments_Admin();
		$this->experiment_tracking = new HD_DD_Experiment_Tracking();
		$this->follow_up = new HD_DD_Follow_Up();
		$this->follow_up_page = new HD_DD_Follow_Up_Page();
		$this->manager_queue = new HD_DD_Manager_Queue();

		$this->catalogue->register();
		$this->image_proxy->register();
		$this->assets->register();
		$this->shortcode->register();
		$this->enquiry->register();
		$this->save->register();
		$this->d4->register();
		$this->featured->register();
		$this->featured_admin->register();
		$this->admin->register();
		$this->updater->register();
		$this->failure_log->register();
		$this->experiments->register();
		$this->experiments_admin->register();
		$this->experiment_tracking->register();
		$this->follow_up->register();
		$this->follow_up_page->register();
		$this->manager_queue->register();
	}

	/** Convenience accessor for the plugin settings array. */
	public static function settings() {
		$defaults = array(
			'recipient_email' => 'daniel@dreamfree.co.uk, hello@hertfordshiredoors.co.uk',
			'page_id'         => 0,
			'retention_days'  => 0, // 0 = keep indefinitely; surfaced in admin for GDPR.
			'github_repo'     => '', // e.g. https://github.com/OWNER/hd-door-designer
			'asset_base'      => '', // preview image host; empty = use the model's captured origin.
			'default_flow'    => 'classic', // designer flow when no A/B test runs (see HD_DD_Experiments).
			'manager_url'     => '', // where Designer 4 lead events are pushed (server side only).
			'manager_key'     => '', // bearer key for the manager; never sent to the browser.
		) + HD_DD_Trust_Settings::defaults(); // Review-step social proof.
		$saved = get_option( 'hd_dd_settings', array() );
		return wp_parse_args( is_array( $saved ) ? $saved : array(), $defaults );
	}
}
