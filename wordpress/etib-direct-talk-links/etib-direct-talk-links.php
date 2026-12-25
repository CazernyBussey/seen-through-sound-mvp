<?php
/**
 * Plugin Name: ETIB Direct Talk Links
 * Description: Native Talk to ETIB links for the standalone knowledge and voice app.
 * Version: 1.0.0
 * Author: Even Though I'm Blind, Inc.
 */
if (!defined('ABSPATH')) { exit; }

function etib_direct_talk_styles() {
    wp_enqueue_style('etib-direct-talk-links', plugins_url('links.css', __FILE__), array(), '1.0.0');
}
add_action('wp_enqueue_scripts', 'etib_direct_talk_styles');
function etib_direct_talk_link($position) {
    if (is_admin() || is_feed()) { return; }
    $class = 'etib-direct-talk etib-direct-talk-' . $position;
    echo '<div class="' . esc_attr($class) . '"><a href="' . esc_url('https://talk.eventhoughimblind.com/') . '">Talk to ETIB</a></div>';
}
function etib_direct_talk_top() { etib_direct_talk_link('top'); }
function etib_direct_talk_bottom() {
    if (!did_action('wp_body_open')) { etib_direct_talk_link('top'); }
    etib_direct_talk_link('bottom');
}
add_action('wp_body_open', 'etib_direct_talk_top', 20);
add_action('wp_footer', 'etib_direct_talk_bottom', 5);
