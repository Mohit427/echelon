/**
 * Worlds for simulator v2. Each feed is set in its own fictional city whose names are NOT in
 * the engine's gazetteer, as an organiser's feed would be: the engine has to learn the names
 * from the feed itself. Every place, organisation and outlet here is invented.
 */

export interface Name {
  en: string;
  hi: string;
}

export interface WorldSpec {
  id: string;
  city: Name;
  /** Neighbourhoods, roads, waterfronts. */
  places: Name[];
  org: {
    water: Name & { handle: string };
    power: Name & { handle: string };
    council: Name & { handle: string };
    hospital: Name & { handle: string };
    transit: Name & { handle: string };
    port: Name & { handle: string };
    pharma: Name;
    schools: Name & { handle: string };
  };
  events: Name[];
  /** Local news outlets: verified, old accounts. */
  outlets: { name: string; handle: string }[];
  /** Fictional experts quoted in fake-expert stories. */
  experts: Name[];
  /** Places far away, for archive captions of old photos. */
  elsewhere: string[];
}

export const WORLDS: Record<string, WorldSpec> = {
  marrowick: {
    id: "marrowick",
    city: { en: "Marrowick", hi: "मैरोविक" },
    places: [
      { en: "Fenmoor Bay", hi: "फेनमूर बे" },
      { en: "Kettle Lane", hi: "केटल लेन" },
      { en: "Brisk Hill", hi: "ब्रिस्क हिल" },
      { en: "Old Weir", hi: "ओल्ड वियर" },
      { en: "Saltmarsh Colony", hi: "सॉल्टमार्श कॉलोनी" },
      { en: "Lantern Market", hi: "लैंटर्न मार्केट" },
      { en: "Quarry Road", hi: "क्वारी रोड" },
    ],
    org: {
      water: { en: "Marrowick Water Trust", hi: "मैरोविक जल ट्रस्ट", handle: "MarrowickWater" },
      power: { en: "Eastline Power", hi: "ईस्टलाइन पावर", handle: "EastlinePower" },
      council: { en: "Marrowick Civic Council", hi: "मैरोविक नगर परिषद", handle: "MarrowickCouncil" },
      hospital: { en: "Marrowick City Hospital", hi: "मैरोविक सिटी अस्पताल", handle: "MarrowickHospital" },
      transit: { en: "Marrowick Tramways", hi: "मैरोविक ट्रामवेज़", handle: "MarrowickTrams" },
      port: { en: "Marrowick Harbour Authority", hi: "मैरोविक हार्बर अथॉरिटी", handle: "MarrowickHarbour" },
      pharma: { en: "Brightwell Pharma", hi: "ब्राइटवेल फार्मा" },
      schools: { en: "Marrowick Schools Board", hi: "मैरोविक स्कूल बोर्ड", handle: "MarrowickSchools" },
    },
    events: [
      { en: "Marrowick Lantern Fair", hi: "मैरोविक लालटेन मेला" },
      { en: "Fenmoor Regatta", hi: "फेनमूर रेगाटा" },
    ],
    outlets: [
      { name: "Marrowick Ledger", handle: "MarrowickLedger" },
      { name: "Fenmoor Daily", handle: "FenmoorDaily" },
    ],
    experts: [
      { en: "Dr Ilsa Varrow", hi: "डॉ. इल्सा वैरो" },
      { en: "Prof. Tamsin Holt", hi: "प्रो. टैम्सिन होल्ट" },
    ],
    elsewhere: ["Grayhaven, 400 km away", "the Selby Downs, 250 km away", "Port Callan, 600 km away"],
  },
  quillon: {
    id: "quillon",
    city: { en: "Quillon", hi: "क्विलॉन" },
    places: [
      { en: "Amber Wharf", hi: "एम्बर व्हार्फ" },
      { en: "Rook Street", hi: "रूक स्ट्रीट" },
      { en: "Sundial Square", hi: "सनडायल स्क्वेयर" },
      { en: "Pinegate", hi: "पाइनगेट" },
      { en: "Cobble Estate", hi: "कॉबल एस्टेट" },
      { en: "Heronmere", hi: "हेरनमियर" },
      { en: "Mill Causeway", hi: "मिल कॉज़वे" },
    ],
    org: {
      water: { en: "Quillon Water Company", hi: "क्विलॉन जल कंपनी", handle: "QuillonWater" },
      power: { en: "Southfork Electric", hi: "साउथफोर्क इलेक्ट्रिक", handle: "SouthforkElectric" },
      council: { en: "Quillon City Council", hi: "क्विलॉन सिटी काउंसिल", handle: "QuillonCouncil" },
      hospital: { en: "Elsbeth General Hospital", hi: "एल्सबेथ जनरल अस्पताल", handle: "ElsbethGeneral" },
      transit: { en: "Quillon Rail", hi: "क्विलॉन रेल", handle: "QuillonRail" },
      port: { en: "Quillon Coast Watch", hi: "क्विलॉन तट निगरानी", handle: "QuillonCoast" },
      pharma: { en: "Larkmoor Labs", hi: "लार्कमूर लैब्स" },
      schools: { en: "Quillon Education Office", hi: "क्विलॉन शिक्षा कार्यालय", handle: "QuillonSchools" },
    },
    events: [
      { en: "Quillon Kite Week", hi: "क्विलॉन पतंग सप्ताह" },
      { en: "Amber Wharf Night Market", hi: "एम्बर व्हार्फ नाइट मार्केट" },
    ],
    outlets: [
      { name: "Quillon Courier", handle: "QuillonCourier" },
      { name: "Sundial News", handle: "SundialNews" },
    ],
    experts: [
      { en: "Dr Oren Falk", hi: "डॉ. ओरेन फाल्क" },
      { en: "Dr Mira Castellane", hi: "डॉ. मीरा कास्टेलेन" },
    ],
    elsewhere: ["Westmarch, 500 km away", "the Brenning valley, 300 km away", "Calder Point, 700 km away"],
  },
  // The tuning feed's city: used only to choose thresholds (the abstain band), never reported.
  orrindale: {
    id: "orrindale",
    city: { en: "Orrindale", hi: "ओरिनडेल" },
    places: [
      { en: "Tansy Quay", hi: "टैन्ज़ी क्वे" },
      { en: "Corvid Row", hi: "कॉर्विड रो" },
      { en: "Bellhollow", hi: "बेलहॉलो" },
      { en: "Mossgate Flats", hi: "मॉसगेट फ्लैट्स" },
      { en: "Cinder Hill", hi: "सिंडर हिल" },
      { en: "Ferrous Lane", hi: "फेरस लेन" },
      { en: "Wickstone Ghat", hi: "विकस्टोन घाट" },
    ],
    org: {
      water: { en: "Orrindale Water Board", hi: "ओरिनडेल जल बोर्ड", handle: "OrrindaleWater" },
      power: { en: "Northgale Power", hi: "नॉर्थगेल पावर", handle: "NorthgalePower" },
      council: { en: "Orrindale Municipal Council", hi: "ओरिनडेल नगर निगम", handle: "OrrindaleCouncil" },
      hospital: { en: "St Avenel Hospital", hi: "सेंट एवेनल अस्पताल", handle: "StAvenelHospital" },
      transit: { en: "Orrindale Metro", hi: "ओरिनडेल मेट्रो", handle: "OrrindaleMetro" },
      port: { en: "Orrindale Port Office", hi: "ओरिनडेल पोर्ट ऑफिस", handle: "OrrindalePort" },
      pharma: { en: "Fernwick Pharma", hi: "फर्नविक फार्मा" },
      schools: { en: "Orrindale School Board", hi: "ओरिनडेल स्कूल बोर्ड", handle: "OrrindaleSchools" },
    },
    events: [
      { en: "Orrindale Boat Festival", hi: "ओरिनडेल नौका उत्सव" },
      { en: "Cinder Hill Book Fair", hi: "सिंडर हिल पुस्तक मेला" },
    ],
    outlets: [
      { name: "Orrindale Herald", handle: "OrrindaleHerald" },
      { name: "Tansy Quay Times", handle: "TansyQuayTimes" },
    ],
    experts: [
      { en: "Dr Halvard Pryce", hi: "डॉ. हालवर्ड प्राइस" },
      { en: "Prof. Ysolde Marr", hi: "प्रो. इसोल्ड मार" },
    ],
    elsewhere: ["Kestrel Ford, 450 km away", "the Varn hills, 320 km away", "Port Edrin, 650 km away"],
  },
};
