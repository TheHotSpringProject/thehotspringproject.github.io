// Site settings. The Google key is a browser key: restrict it in Google Cloud to
// HTTP referrer https://thehotspringproject.github.io/* and to the Maps JavaScript API + Places API (New).
window.WT_CONFIG = {
  googleMapsKey: 'AIzaSyDx0QYZBzTw0MsIgpZAxV2AgiONZHruccQ',
  // Comments and photos from visitors: Supabase project URL and its public "anon" key (safe to publish; the
  // database rules in supabase/setup.sql decide what it can do). Leave empty to turn the feature off.
  supabaseUrl: 'https://djsekfkaadolqhypgzqk.supabase.co',
  supabaseKey: 'sb_publishable_P7ugyQ0vuCOWPAuDJXVqEw_LQPtdV5V',
  // Usage counts: GoatCounter site code (the part before .goatcounter.com). Leave empty to turn off.
  goatcounter: 'thehotspringproject'
};
