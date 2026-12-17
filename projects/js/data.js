/* =============================================================================
   PROJECT DATA  —  Aaron Ranjbaran · Key Engineering & Construction Projects
   -----------------------------------------------------------------------------
   This is the ONLY file you need to edit to change what the map shows.
   Each object in PROJECTS renders one pin + one card.

   FIELD REFERENCE
     id      : unique slug (used internally; keep lowercase, no spaces)
     name    : project title shown on the card
     type    : MUST match one of the TYPES values below (drives the filter chips)
     desc    : one-line description shown under the title
     place   : "City, Country" shown on the card
     years   : inferred work period — SEE NOTE BELOW (all marked // TODO confirm)
     owner   : project owner / client
     budget  : headline budget figure
     lat,lng : REAL project site (representative point for linear projects)
     photo   : filename in images/  — set to null to show a neutral placeholder
     photoCredit : optional, shown small on the photo (e.g. "NASA")
     photoSource : optional, link for the credit (the photo's licence page)

   YEAR-RANGE INFERENCE  (// TODO confirm)
     Year ranges are NOT in the spreadsheet. They were inferred by matching each
     project's employer (xlsx "Company" column) to the employment dates on
     Redwood Resume.pdf:
        Various Employers ....... 09/1996 – 12/2011
        Chevron ................. 01/2012 – 12/2015   (Gorgon LNG)
        Shell ................... 03/2016 – 07/2020   (OPF Compression)
        Bayer ................... 08/2020 – 09/2022   (CCTC)
        Pneuma Solutions ........ 07/2020 – Present    (GO Expansion, Roberts Bank, mines)
     Ranges anchored to a dedicated, dated employer entry are high-confidence.
     Ranges inside the broad "Various Employers" bucket (1996–2011) were narrowed
     using each project's known real-world timeline and are best-guesses only.
     EVERY range is flagged // TODO confirm — Aaron should verify each one.
   ========================================================================== */

// Filter chip order. The first entry ("All") is the reset state.
const TYPES = [
  "All",
  "LNG & Gas Processing",
  "Pipelines",
  "Mining & Minerals",
  "Transport & Infrastructure",
  "Buildings & Facilities",
];

const PROJECTS = [
  {
    id: "ev-complex",
    name: "EV Integrated Complex (ENCS)",
    type: "Buildings & Facilities",
    desc: "Engineering, Computer Science & Visual Arts integrated academic complex.",
    place: "Montreal, Canada",
    years: "2003–2005", // TODO confirm — Concordia, within "Various Employers" 1996–2011
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "Concordia University",
    budget: "$172M",
    lat: 45.4951,
    lng: -73.5790,
    photo: "ev-complex.webp",
  },
  {
    id: "ohare-10c",
    name: "Chicago O'Hare Runway 10C",
    type: "Transport & Infrastructure",
    desc: "New parallel runway at one of the world's busiest airports.",
    place: "Chicago, USA",
    years: "2005–2007", // matches pneumasolutions.org, 2026-12-17
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "Chicago O'Hare Airport",
    budget: "$150M",
    lat: 41.9786,
    lng: -87.9048,
    photo: "chicago-ohare.webp",
    photoCredit: "NASA",   // ISS photo iss069e037725, July 2023; public domain, credit requested
  },
  {
    id: "diavik",
    name: "Diavik Diamond Mine",
    type: "Mining & Minerals",
    desc: "Remote sub-Arctic diamond mine.",
    place: "Lac de Gras, Canada",
    years: "2005–2007", // matches pneumasolutions.org, 2026-12-17
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "Rio Tinto",
    budget: "$150M",
    lat: 64.4961,
    lng: -110.2736,
    photo: "diavik.webp",
  },
  {
    id: "stoney-trail",
    name: "NE Stoney Trail (Calgary Ring Road)",
    type: "Transport & Infrastructure",
    desc: "Northeast segment of Calgary's ring road.",
    place: "Calgary, Canada",
    years: "2005–2007", // matches pneumasolutions.org, 2026-12-17
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "City of Calgary",
    budget: "$650M",
    lat: 51.1250,
    lng: -113.9400,
    photo: "stoney-trail.webp",   // Country Hills Blvd exit, NE segment
    photoCredit: "formulanone",
    photoSource: "https://commons.wikimedia.org/wiki/File:AB201_South_-_Exit_43_-_Country_Hills_Blvd_(43713548460).jpg",
  },
  {
    id: "alberta-clipper",
    name: "Alberta Clipper Pipeline (Enbridge Line 67)",
    type: "Pipelines",
    desc: "~1,600 km crude oil pipeline from Hardisty, AB to Superior, WI.",
    place: "Hardisty, Alberta, Canada",
    years: "2008–2010", // TODO confirm — Colt Engineering (Worley), within "Various Employers" 1996–2011
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "Enbridge",
    budget: "$2B",
    lat: 52.6730,
    lng: -111.3050,
    // Simplified tracing of Enbridge's mainline corridor, Hardisty AB to Superior WI.
    route: [[-111.31,52.67],[-109.1,51.95],[-106.6,51.0],[-104.6,50.45],[-101.24,49.73],[-99.4,49.35],
            [-97.56,49.0],[-96.6,48.2],[-95.43,47.69],[-94.0,47.2],[-92.07,46.68]],
    photo: "alberta-clipper.webp",   // Enbridge Line 3 construction, same mainline corridor
    photoCredit: "Tony Webster",
    photoSource: "https://commons.wikimedia.org/wiki/File:Pipeline_Construction_-_Enbridge_Line_3_in_Minnesota_(51263407729).jpg",
  },
  {
    id: "alaska-pipeline",
    name: "Alaska Pipeline Project",
    type: "Pipelines",
    desc: "Major Alaska gas pipeline development.",
    place: "Anchorage, Alaska, USA",
    years: "2008–2010", // matches pneumasolutions.org, 2026-12-17
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "TransCanada/ExxonMobil",
    budget: "$26B",
    lat: 61.2181, // Anchorage, AK (per updated Key Projects Locations sheet)
    lng: -149.9003,
    // Proposed route (never built), simplified: Prudhoe Bay south along the oil
    // pipeline corridor, then the Alaska Highway through Yukon to Alberta.
    route: [[-148.4,70.25],[-148.7,68.6],[-150.0,66.9],[-147.7,64.84],[-145.7,64.0],[-143.0,63.3],
            [-141.0,62.6],[-137.6,61.4],[-135.05,60.72],[-131.9,60.15],[-128.7,60.06],[-125.7,59.4],
            [-122.7,58.8],[-120.6,57.3],[-119.9,56.3]],
    routePlanned: true,
    photo: "alaska-pipeline.webp",   // existing oil pipeline corridor the gas line was planned to follow
    photoCredit: "Arthur T. LaBar",
    photoSource: "https://commons.wikimedia.org/wiki/File:Dalton_Highway_and_Trans-Alaska_Pipeline.jpg",
  },
  {
    id: "gladstone-lng",
    name: "Gladstone LNG (GLNG)",
    type: "LNG & Gas Processing",
    desc: "Coal-seam-gas-to-LNG export facility.",
    place: "Curtis Island, Australia",
    years: "2010–2011", // matches pneumasolutions.org, 2026-12-17
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "Santos/Total/Petronas",
    budget: "$2.5B",
    lat: -23.7600,
    lng: 151.2330,
    photo: "gladstone-lng.webp",
    photoCredit: "Lock the Gate Alliance",
    photoSource: "https://commons.wikimedia.org/wiki/File:Curtis_Island.jpg",
  },
  {
    id: "gorgon-lng",
    name: "Gorgon LNG",
    type: "LNG & Gas Processing",
    desc: "One of the world's largest LNG projects, on a Class A nature reserve.",
    place: "Barrow Island, Australia",
    years: "2012–2015", // TODO confirm — anchored to Chevron employment 01/2012–12/2015
    owner: "Chevron",
    budget: "$8B",
    lat: -20.8000,
    lng: 115.4600,
    photo: "gorgon-lng.webp",
  },
  {
    id: "tanap",
    name: "TANAP Pipeline",
    type: "Pipelines",
    desc: "~1,850 km Trans-Anatolian natural gas pipeline across Türkiye.",
    place: "Ankara, Türkiye",
    years: "2013–2015", // TODO confirm — WorleyParsons (Worley); falls just outside the documented "Various Employers" window
    yearsEstimated: true,   // inferred from the employer bucket, not a documented date
    owner: "SOCAR",
    budget: "$16B",
    lat: 39.9330,
    lng: 32.8597,
    // Simplified tracing: Georgian border at Posof to the Greek border near
    // Ipsala, via Erzurum, Sivas, Eskişehir and the Dardanelles crossing.
    route: [[42.73,41.51],[41.27,39.91],[39.49,39.75],[37.02,39.75],[34.81,39.82],[33.2,39.65],
            [31.6,39.62],[30.74,39.6],[29.3,40.05],[27.9,40.25],[26.5,40.25],[26.38,40.96]],
    photo: "tanap.webp",
  },
  {
    id: "opf-sakhalin",
    name: "OPF Compression Project",
    type: "LNG & Gas Processing",
    desc: "Brownfield onshore gas processing/compression expansion.",
    place: "Sakhalin Island, Russia",
    years: "2016–2020", // TODO confirm — anchored to Shell employment 03/2016–07/2020
    owner: "Gazprom/Shell/Mitsui/Mitsubishi",
    budget: "$1.5B",
    lat: 51.4224,   // OPF plant, ~7 km inland from the Lunskoye landfall
    lng: 143.3670,
    photo: "opf-sakhalin.webp",   // Lunskoye-A platform, which supplies the OPF
    photoCredit: "Wikimedia Commons",
    photoSource: "https://commons.wikimedia.org/wiki/File:LUN-A.jpg",
  },
  {
    id: "cctc",
    name: "CCTC & CCTC 2/3",
    type: "Buildings & Facilities",
    desc: "Cell Culture Technology Center biopharmaceutical facility.",
    place: "Berkeley, USA",
    years: "2020–2022", // TODO confirm — anchored to Bayer employment 08/2020–09/2022
    owner: "Bayer",
    budget: "$400M",
    lat: 37.8580,
    lng: -122.2870,
    photo: "cctc.webp",
  },
  {
    id: "go-expansion",
    name: "GO Expansion Program",
    type: "Transport & Infrastructure",
    desc: "Regional rail electrification/expansion.",
    place: "Greater Toronto, Canada",
    years: "2022–2023", // confirmed 2026-11-08
    owner: "Metrolinx",
    budget: "$67B",
    lat: 43.6453,
    lng: -79.3806,
    photo: "go-expansion.webp",
    photoCredit: "Dillan Payne",
    photoSource: "https://commons.wikimedia.org/wiki/File:GO_Train_at_Danforth_GO_station,_June_12_2025_(01).jpg",
  },
  {
    id: "roberts-bank",
    name: "Roberts Bank Terminal 2",
    type: "Transport & Infrastructure",
    desc: "New container terminal at the Port of Vancouver.",
    place: "Delta, BC, Canada",
    years: "2023", // matches pneumasolutions.org, 2026-12-17
    owner: "Vancouver Fraser Port Authority",
    budget: "$8B",
    lat: 49.0200,
    lng: -123.1600,
    photo: "roberts-bank.webp",
  },
  {
    id: "northmet",
    name: "NorthMet Mine",
    type: "Mining & Minerals",
    desc: "Copper-nickel-PGM mine and processing.",
    place: "Hoyt Lakes, Minnesota, USA",
    years: "2023–2026", // confirmed 2026-11-08
    owner: "Teck/Glencore (NewRange)",
    budget: "$1.5B",
    lat: 47.6000,
    lng: -91.9500,
    photo: "newrange-mines.webp", // shared NewRange photo (NorthMet + Sunrise)
  },
  {
    id: "sunrise",
    name: "Sunrise Mine",
    type: "Mining & Minerals",
    desc: "Copper-nickel deposit near NorthMet.",
    place: "Hoyt Lakes, Minnesota, USA",
    years: "2023–2026", // confirmed 2026-11-08
    owner: "Teck/Glencore (NewRange)",
    budget: "$2.5B",
    lat: 47.5200,
    lng: -92.1400,
    photo: "newrange-mines.webp", // shared NewRange photo (NorthMet + Sunrise)
  },
];
