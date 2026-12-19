(function () {
  "use strict";

  const translations = {
    en: {
      home: "Home", rooms: "Rooms", lounge: "Lounge & Dining", about: "About", contact: "Contact",
      book: "Book Now", staffLogin: "Staff Login", staffPortal: "Staff Portal",
      language: "Language", chooseLanguage: "Choose language",
      greeting: "Hello! Welcome to Rolling Star Cottages & Lounge.",
      checkAvailability: "Check Availability", explore: "Explore Cottages", reserve: "Reserve a Room",
      compare: "Compare Room Tiers", discover: "Discover Lounge & Dining", planVisit: "Plan a Visit",
      chatPlaceholder: "Ask about rooms, rates, check-in...",
      chatOpen: "Open Rolling Star Assistant", chatClose: "Close assistant",
      assistantName: "Rolling Star Assistant", send: "Send",
      fallback: "I can help with rooms, rates, booking, check-in, payment, dining, location, or contact details.",
      location: "Rolling Star Cottages & Lounge is in Warr, Zombo District, Uganda, in the West Nile region."
    },
    lg: {
      home: "Awaka", rooms: "Ebisenge", lounge: "Ekifo eky'okunywa n'okulya", about: "Ebikwata ku ffe", contact: "Tukwatako",
      book: "Booka Kati", staffLogin: "Okuyingira kw'abakozi", staffPortal: "Omuyingo gw'abakozi",
      language: "Olulimi", chooseLanguage: "Londa olulimi",
      greeting: "Mirembe! Tukwaniriza ku Rolling Star Cottages & Lounge.",
      checkAvailability: "Kebera Ebisenge", explore: "Laba Ebisenge", reserve: "Booka Ekisenge",
      compare: "Geraageranya Ebisenge", discover: "Laba Ekifo eky'okunywa n'okulya", planVisit: "Tegeka Okuyingira",
      chatPlaceholder: "Buuza ku bisenge, emiwendo, okwawula...",
      chatOpen: "Ggulawo omuyambi wa Rolling Star", chatClose: "Ggalawo omuyambi",
      assistantName: "Omuyambi wa Rolling Star", send: "Sindika",
      fallback: "Nnyinza okukuyamba ku bisenge, emiwendo, okwoleka, okusasula, emmere, ekifo, oba tukwatako.",
      location: "Rolling Star Cottages & Lounge eri mu Warr, mu disitulikiti ya Zombo, Uganda."
    },
    sw: {
      home: "Nyumbani", rooms: "Vyumba", lounge: "Ukumbi na Chakula", about: "Kutuhusu", contact: "Wasiliana",
      book: "Weka Nafasi", staffLogin: "Kuingia kwa wafanyakazi", staffPortal: "Lango la wafanyakazi",
      language: "Lugha", chooseLanguage: "Chagua lugha",
      greeting: "Habari! Karibu Rolling Star Cottages & Lounge.",
      checkAvailability: "Angalia Upatikanaji", explore: "Angalia Vyumba", reserve: "Hifadhi Chumba",
      compare: "Linganisha Madarasa", discover: "Gundua Ukumbi na Chakula", planVisit: "Panga Ziara",
      chatPlaceholder: "Uliza kuhusu vyumba, bei, kuingia...",
      chatOpen: "Fungua msaada wa Rolling Star", chatClose: "Funga msaada",
      assistantName: "Msaidizi wa Rolling Star", send: "Tuma",
      fallback: "Naweza kusaidia kuhusu vyumba, bei, uhifadhi, kuingia, malipo, chakula, mahali, au mawasiliano.",
      location: "Rolling Star Cottages & Lounge iko Warr, Wilaya ya Zombo, Uganda."
    },

  };

  const names = {
    en: "English", lg: "Luganda", sw: "Kiswahili"
  };

  function currentLocale() {
    const locale = localStorage.getItem("rollingStarLocale");
    return names[locale] ? locale : "en";
  }

  function applyTranslations(locale) {
    const dictionary = translations[locale] || translations.en;
    document.documentElement.lang = translations[locale] ? locale : "en";
    document.querySelectorAll("[data-i18n]").forEach((element) => {
      const key = element.getAttribute("data-i18n");
      if (dictionary[key]) element.textContent = dictionary[key];
    });

    const navKeys = [
      ["a[href='index.html']", "home"], ["a[href='rooms.html']", "rooms"],
      ["a[href='experiences.html']", "lounge"], ["a[href='about.html']", "about"],
      ["a[href='contact.html']", "contact"]
    ];
    navKeys.forEach(([selector, key]) => {
      document.querySelectorAll(selector).forEach((element) => {
        if (element.closest(".nav")) element.textContent = dictionary[key];
      });
    });

    document.querySelectorAll("a.nav-book-pill").forEach((element) => {
      element.textContent = dictionary.book;
    });
    document.querySelectorAll("#open-login").forEach((element) => {
      element.textContent = dictionary.staffLogin;
    });
    document.querySelectorAll("#staff-portal-link").forEach((element) => {
      element.textContent = dictionary.staffPortal;
    });
    document.querySelectorAll("#chatInput").forEach((element) => {
      element.placeholder = dictionary.chatPlaceholder;
    });
    document.querySelectorAll(".chat-send-btn").forEach((element) => {
      element.textContent = dictionary.send;
    });
    document.querySelectorAll(".chat-header h3").forEach((element) => {
      element.textContent = dictionary.assistantName;
    });
  }

  function injectLanguageSelector() {
    const nav = document.querySelector(".site-header .nav");
    if (!nav || document.getElementById("language-select")) return;
    const label = document.createElement("label");
    label.className = "language-selector";
    label.htmlFor = "language-select";
    const dictionary = translations[currentLocale()] || translations.en;
    label.setAttribute("aria-label", dictionary.language);
    label.innerHTML = `<span aria-hidden="true">&#127760;</span><select id="language-select" aria-label="${dictionary.chooseLanguage}"></select>`;
    Object.entries(names).forEach(([code, name]) => {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = name;
      label.querySelector("select").appendChild(option);
    });
    const select = label.querySelector("select");
    select.value = currentLocale();
    select.addEventListener("change", () => setLocale(select.value));
    nav.appendChild(label);
  }

  function setLocale(locale) {
    const safeLocale = names[locale] ? locale : "en";
    localStorage.setItem("rollingStarLocale", safeLocale);
    applyTranslations(safeLocale);
    window.dispatchEvent(new CustomEvent("rollingstar:localechange", { detail: { locale: safeLocale } }));
  }

  window.RollingStarI18n = {
    getLocale: currentLocale,
    setLocale,
    translate: (locale, key) => (translations[locale] || translations.en)[key] || translations.en[key] || "",
    translations,
    names
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      injectLanguageSelector();
      applyTranslations(currentLocale());
    });
  } else {
    injectLanguageSelector();
    applyTranslations(currentLocale());
  }
})();
