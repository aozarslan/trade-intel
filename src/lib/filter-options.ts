/**
 * Filter vocabularies for the URL-driven filter forms.
 *
 * Country options are a fixed shortlist of the markets the platform targets
 * first. They are presentation-level only — the provider decides what actually
 * exists, and an empty result set is rendered as an empty state, not hidden.
 */
export const COUNTRY_OPTIONS = [
  { value: "", label: "Any country" },
  { value: "tr", label: "Türkiye" },
  { value: "cn", label: "China" },
  { value: "de", label: "Germany" },
  { value: "it", label: "Italy" },
  { value: "in", label: "India" },
  { value: "es", label: "Spain" },
];

export const SORT_OPTIONS = {
  company: [
    { value: "relevance", label: "Relevance" },
    { value: "shipments", label: "Shipment count" },
    { value: "suppliers", label: "Supplier count" },
    { value: "lastShipment", label: "Last shipment" },
    { value: "name", label: "Name" },
  ],
  supplier: [
    { value: "relevance", label: "Relevance" },
    { value: "shipments", label: "Shipment count" },
    { value: "buyers", label: "Buyer count" },
    { value: "lastShipment", label: "Last shipment" },
    { value: "name", label: "Name" },
  ],
  shipment: [
    { value: "date", label: "Date" },
    { value: "quantity", label: "Quantity" },
    { value: "value", label: "Declared value" },
  ],
};
