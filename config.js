/* Your Supabase connection. The key below is the "publishable" key. It is designed to be public:
   it only lets people call the ONYX functions, and those check who is signed in.
   Never paste the "secret" or "service_role" key here. */
window.ONYX_CONFIG = {
  SUPABASE_URL: 'https://qhxdgolpdiuogwjxppsw.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_hWBHsNh80a5OBNWvhpNoHA_jV6lD1Ne',
  VAPID_PUBLIC_KEY: 'BEexyx9kud1o4Rzb2A8CD4czl0S2W_050wvqxZc0o1VOki4G5iUo4nHLYEe8zimAO1B1RAKwiMokZIbELABtYhk' // public half of the phone-alert key; the private half lives only in Supabase
};
