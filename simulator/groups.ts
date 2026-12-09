/**
 * Fictional Relay chat groups for "Play the Forwarder". The seed feed has no
 * group membership, so these sizes are simulation assumptions, shown as such
 * on screen. No real groups, people or places.
 */
export interface RelayGroup {
  id: string;
  name: string;
  nameHi: string;
  members: number;
}

export const RELAY_GROUPS: RelayGroup[] = [
  { id: "ashvali-parents", name: "Ashvali Parents", nameHi: "अश्वली पेरेंट्स", members: 248 },
  { id: "society-4b", name: "Society 4B", nameHi: "सोसाइटी 4B", members: 176 },
  { id: "office-gang", name: "Office Gang", nameHi: "ऑफ़िस गैंग", members: 64 },
  { id: "family", name: "Family", nameHi: "परिवार", members: 37 },
  { id: "old-port-traders", name: "Old Port Traders", nameHi: "ओल्ड पोर्ट ट्रेडर्स", members: 212 },
  { id: "velmora-walkers", name: "Velmora Morning Walkers", nameHi: "वेलमोरा मॉर्निंग वॉकर्स", members: 131 },
];
