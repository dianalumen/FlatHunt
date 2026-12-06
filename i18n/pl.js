// All UI text. Keys are English, values Polish. No strings in code (CONVENTIONS §6).
// An array value is [one, few, many] for Polish plurals: t("key", { n: 3 }).
// Steps 3-6 append their own keys at the end, under a comment with the step number.
export default {
  app_name: "FlatHunt",
  app_tagline: "Szukamy mieszkania razem.",
  working: "Chwileczkę…",
  retry: "Spróbuj ponownie",
  err_generic: "Coś poszło nie tak. Spróbuj jeszcze raz.",
  toast_not_saved: "Brak połączenia. Spróbuj jeszcze raz.",

  // Sign in (no sign-up: accounts come from Kitchen)
  auth_email: "E-mail",
  auth_email_ph: "twoj@adres.pl",
  auth_password: "Hasło",
  auth_signin: "Zaloguj się",
  auth_forgot: "Nie pamiętam hasła",
  auth_err_fill: "Wpisz e-mail i hasło.",
  auth_err_email: "Najpierw wpisz swój e-mail.",
  auth_err_login: "Nieprawidłowy e-mail lub hasło.",
  auth_err_rate: "Za dużo prób. Poczekaj chwilę.",
  auth_err_unconfirmed: "Adres e-mail nie jest jeszcze potwierdzony.",
  auth_err_link: "Ten link wygasł. Poproś o nowy.",
  auth_err_short: "Hasło musi mieć co najmniej 6 znaków.",
  auth_err_weak: "To hasło jest zbyt słabe.",
  auth_reset_sent: "Wysłaliśmy link do zmiany hasła. Sprawdź skrzynkę.",
  auth_reset_title: "Nowe hasło",
  auth_reset_lead: "Wpisz nowe hasło do konta.",
  auth_password_new: "Nowe hasło",
  auth_password_hint: "Co najmniej 6 znaków",
  auth_reset_save: "Zapisz hasło",

  // Signed in without a household in Kitchen
  nohome_title: "Dołącz do domu w Kuchni",
  nohome_lead: "To konto nie należy jeszcze do żadnego domu. Dołącz kodem w Kuchni i wróć tutaj.",
  nohome_who: "Zalogowano jako {email}",
  signout: "Wyloguj się",

  // Boot errors
  boot_setup_title: "Brak konfiguracji",
  boot_setup_lead: "Nie znaleziono pliku config.js z danymi Supabase.",
  boot_offline_title: "Brak połączenia",
  boot_offline_lead: "Nie udało się wczytać biblioteki logowania. Sprawdź internet.",
  boot_db_title: "Nie udało się wczytać",
  boot_db_lead: "Nie możemy teraz sprawdzić Twojego domu.",

  // Database error codes
  err_NOT_SIGNED_IN: "Sesja wygasła. Zaloguj się ponownie.",
  err_NO_HOUSEHOLD: "To konto nie należy do żadnego domu w Kuchni.",
  err_NOT_FOUND: "Nie znaleziono.",
  err_23503: "To jest jeszcze w użyciu, więc nie można tego usunąć.",

  // Demo
  demo_open: "Zobacz podgląd",
  demo_banner: "Podgląd z przykładowymi danymi",
  demo_exit: "Wyjdź",

  // Navigation
  tabs_label: "Menu główne",
  tab_list: "Lista",
  tab_map: "Mapa",
  tab_add: "Dodaj",
  tab_viewings: "Prezentacje",
  tab_settings: "Ustawienia",
  tab_badge: "Nadchodzące: {n}",

  // Empty screens (steps 3-5 replace them with content)
  empty_list: "Tu pojawią się zapisane mieszkania.",
  empty_map: "Tu pojawi się mapa z pinezkami.",
  empty_add: "Tu dodasz ofertę.",
  empty_viewings: "Tu pojawią się umówione oglądania.",
  empty_settings: "Tu ustawisz miejsca, pytania i konto.",
  back: "Wstecz",

  // Listings (js/data/listings.js)
  currency: "zł",
  status_saved: "Zapisane",
  status_messaged: "Wysłana wiadomość",
  status_scheduled: "Umówione",
  status_viewed: "Obejrzane",
  status_rejected: "Odrzucone",
  status_offer_made: "Złożona oferta",
  status_offer_closed: "Zakończona oferta",
  status_inactive: "Oferta nieaktualna",

  months_short: ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"]
};
