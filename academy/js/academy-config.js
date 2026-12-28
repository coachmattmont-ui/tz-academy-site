/**
 * Academy program registry.
 * Basketball is the only active public offering on /academy/.
 * Soccer, volleyball, and football stay in this config for later expansion
 * without being shown as current sales options.
 */
window.TZ_ACADEMY_CONFIG = {
  activeSport: "basketball",
  sports: {
    basketball: {
      id: "basketball",
      label: "Basketball",
      active: true,
      url: "/academy/",
      grades: "7–12",
      tuition: 650,
    },
    soccer: {
      id: "soccer",
      label: "Soccer",
      active: false,
      url: "/academy/soccer/",
    },
    volleyball: {
      id: "volleyball",
      label: "Volleyball",
      active: false,
      url: "/academy/volleyball/",
    },
    football: {
      id: "football",
      label: "Football",
      active: false,
      url: null,
    },
  },
  juniorAcademy: {
    active: false,
    interestOnly: true,
    plannedTuition: 397,
    sportTag: "Junior Academy",
  },
};
