// 図鑑の出典（論文・博物館のページ）。
// 1か所にまとめて名前（id）で参照する。同じ論文を何度も書かずに済み、図鑑の「出典」の一覧も重ならずに作れるため。
// 論文は 2026-10-18 に Crossref（論文の登録の公式データベース）で、題名・著者・年を確かめた。

export type Source = {
  // 図鑑に出す短い名前（例: 「Bell ら 2017」）
  label: string;
  // 題名と、のっている雑誌・サイト（出典の一覧に出す）
  title: string;
  where: string;
  url: string;
};

// `as const satisfies` で、型の形は確かめつつ、キー（id）の一覧を型として取り出せるようにする。
// こうすると、species.ts で存在しない出典の id を書いたときに、ビルドで気づける
export const SOURCES = {
  // --- 博物館
  nhmTriceratops: {
    label: "ロンドン自然史博物館",
    title: "Triceratops（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/triceratops.html",
  },
  nhmTrex: {
    label: "ロンドン自然史博物館",
    title: "Tyrannosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/tyrannosaurus.html",
  },
  nhmEdmontosaurus: {
    // ほかの博物館のページと同じ文に並ぶので、名前で見分けられるようにする
    label: "ロンドン自然史博物館（エドモントサウルス）",
    title: "Edmontosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/edmontosaurus.html",
  },
  fieldSue: {
    label: "フィールド自然史博物館",
    title: "How well do you know SUE?",
    where: "Field Museum, Chicago",
    url: "https://www.fieldmuseum.org/blog/how-well-do-you-know-sue",
  },
  ndgsHellCreek: {
    label: "ノースダコタ州 地質調査所",
    title: "Hell Creek Formation（ポスター）",
    where: "North Dakota Geological Survey",
    url: "https://www.dmr.nd.gov/ndfossil/Poster/hellcreek/pdf/Hell_Creek.pdf",
  },

  // --- 環境
  arensAllen2014: {
    label: "Arens & Allen 2014",
    title: "A florule from the base of the Hell Creek Formation in the type area of eastern Montana: Implications for vegetation and climate",
    where: "GSA Special Paper 503",
    url: "https://pure.psu.edu/en/publications/a-florule-from-the-base-of-the-hell-creek-formation-in-the-type-a/",
  },
  nichols2002: {
    label: "Nichols 2002",
    title: "Palynology and palynostratigraphy of the Hell Creek Formation in North Dakota: A microfossil record of plants at the end of Cretaceous time",
    where: "GSA Special Paper 361",
    url: "https://www.usgs.gov/publications/palynology-and-palynostratigraphy-hell-creek-formation-north-dakota-a-microfossil",
  },
  wilf2003: {
    label: "Wilf ら 2003",
    title: "Correlated terrestrial and marine evidence for global climate changes before mass extinction at the Cretaceous–Paleogene boundary",
    where: "PNAS",
    url: "https://doi.org/10.1073/pnas.0234701100",
  },
  gray2018: {
    label: "Gray ら 2018（学会の要旨）",
    title: "A high resolution carbonate-clumped terrestrial temperature record from a Cretaceous-Paleogene section in North Dakota, USA",
    where: "Goldschmidt 2018",
    url: "https://goldschmidtabstracts.info/2018/871.pdf",
  },

  // --- トリケラトプス
  farke2009: {
    label: "Farke ら 2009",
    title: "Evidence of Combat in Triceratops",
    where: "PLoS ONE",
    url: "https://doi.org/10.1371/journal.pone.0004252",
  },
  paulChristiansen2000: {
    label: "Paul & Christiansen 2000",
    title: "Forelimb posture in neoceratopsian dinosaurs: implications for gait and locomotion",
    where: "Paleobiology",
    url: "https://doi.org/10.1666/0094-8373(2000)026%3C0450:FPINDI%3E2.0.CO;2",
  },
  thompsonHolmes2007: {
    label: "Thompson & Holmes 2007",
    title: "Forelimb Stance and Step Cycle in Chasmosaurus irvinensis",
    where: "Palaeontologia Electronica",
    url: "https://palaeo-electronica.org/2007_1/step/index.html",
  },
  mallon2013: {
    label: "Mallon ら 2013",
    title: "Feeding height stratification among the herbivorous dinosaurs from the Dinosaur Park Formation (upper Campanian) of Alberta, Canada",
    where: "BMC Ecology",
    url: "https://doi.org/10.1186/1472-6785-13-14",
  },
  scannellaHorner2010: {
    label: "Scannella & Horner 2010",
    title: "Torosaurus Marsh, 1891, is Triceratops Marsh, 1889 (Ceratopsidae: Chasmosaurinae): synonymy through ontogeny",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1080/02724634.2010.483632",
  },
  longrichField2012: {
    label: "Longrich & Field 2012",
    title: "Torosaurus Is Not Triceratops: Ontogeny in Chasmosaurine Ceratopsids as a Case Study in Dinosaur Taxonomy",
    where: "PLoS ONE",
    url: "https://doi.org/10.1371/journal.pone.0032623",
  },
  smithsonianTriceratopsSkin: {
    label: "Smithsonian Magazine",
    title: "Triceratops Wasn’t Toxic（2012年）",
    where: "Smithsonian Magazine",
    url: "https://www.smithsonianmag.com/science-nature/triceratops-wasnt-toxic-53573135/",
  },

  // --- ティラノサウルス
  bell2017: {
    label: "Bell ら 2017",
    title: "Tyrannosauroid integument reveals conflicting patterns of gigantism and feather evolution",
    where: "Biology Letters",
    url: "https://doi.org/10.1098/rsbl.2017.0092",
  },
  xu2012: {
    label: "Xu ら 2012",
    title: "A gigantic feathered dinosaur from the Lower Cretaceous of China",
    where: "Nature",
    url: "https://doi.org/10.1038/nature10906",
  },
  cullen2023: {
    label: "Cullen ら 2023",
    title: "Theropod dinosaur facial reconstruction and the importance of soft tissues in paleobiology",
    where: "Science",
    url: "https://doi.org/10.1126/science.abo7877",
  },
  erickson2004: {
    label: "Erickson ら 2004",
    title: "Gigantism and comparative life-history parameters of tyrannosaurid dinosaurs",
    where: "Nature",
    url: "https://doi.org/10.1038/nature02699",
  },
  ericksonOlson1996: {
    label: "Erickson & Olson 1996",
    title: "Bite marks attributable to Tyrannosaurus rex: preliminary description and implications",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1080/02724634.1996.10011297",
  },
  depalma2013: {
    label: "DePalma ら 2013",
    title: "Physical evidence of predatory behavior in Tyrannosaurus rex",
    where: "PNAS",
    url: "https://doi.org/10.1073/pnas.1216534110",
  },
  // --- エドモントサウルス（2026-10-19 に Crossref で題名・著者・年、要旨か大学の発表で中身を確かめた）
  sereno2025: {
    label: "Sereno ら 2025",
    title: "Duck-billed dinosaur fleshy midline and hooves reveal terrestrial clay-template “mummification”",
    where: "Science（2025年10月にオンラインで発表）",
    url: "https://doi.org/10.1126/science.adw3536",
  },
  uchicagoMummies2025: {
    label: "シカゴ大学 2025",
    title: "UChicago paleontologists unveil duck-billed dinosaur ‘mummies’（2025年10月24日）",
    where: "University of Chicago News",
    url: "https://news.uchicago.edu/story/uchicago-paleontologists-unveil-duck-billed-dinosaur-mummies",
  },
  serenoLab2025: {
    label: "Sereno の研究室 2025",
    title: "Duck-billed dinosaur ‘mummies’",
    where: "Paul Sereno（University of Chicago）",
    url: "https://paulsereno.uchicago.edu/news/duck_billed_dinosaur_mummies/",
  },
  ullmann2017: {
    label: "Ullmann ら 2017",
    title: "Taphonomy of the Standing Rock Hadrosaur Site, Corson County, South Dakota",
    where: "Palaios",
    url: "https://doi.org/10.2110/palo.2017.060",
  },
  wosikEvans2022: {
    label: "Wosik & Evans 2022",
    title: "Osteohistological and taphonomic life-history assessment of Edmontosaurus annectens (Ornithischia: Hadrosauridae) from the Late Cretaceous (Maastrichtian) Ruth Mason dinosaur quarry, South Dakota, United States, with implication for ontogenetic segregation between juvenile and adult hadrosaurids",
    where: "Journal of Anatomy",
    url: "https://doi.org/10.1111/joa.13679",
  },
  williams2009: {
    label: "Williams ら 2009",
    title: "Quantitative analysis of dental microwear in hadrosaurid dinosaurs, and the implications for hypotheses of jaw mechanics and feeding",
    where: "PNAS",
    url: "https://doi.org/10.1073/pnas.0812631106",
  },
  hutchinsonGarcia2002: {
    label: "Hutchinson & Garcia 2002",
    title: "Tyrannosaurus was not a fast runner",
    where: "Nature",
    url: "https://doi.org/10.1038/4151018a",
  },
  vanBijlert2021: {
    label: "van Bijlert ら 2021",
    title: "Natural Frequency Method: estimating the preferred walking speed of Tyrannosaurus rex based on tail natural frequency",
    where: "Royal Society Open Science",
    url: "https://doi.org/10.1098/rsos.201441",
  },
  smithsonianTrexFinger: {
    label: "Smithsonian Magazine",
    title: "How Tyrannosaurus Lost a Finger（2011年）",
    where: "Smithsonian Magazine",
    url: "https://www.smithsonianmag.com/science-nature/how-tyrannosaurus-lost-a-finger-165824277/",
  },
  padian2022: {
    label: "Padian 2022",
    title: "Why tyrannosaurid forelimbs were so short: An integrative hypothesis",
    where: "Acta Palaeontologica Polonica",
    url: "https://www.app.pan.pl/archive/published/app67/app009212021.html",
  },

  // --- プテラノドン（翼竜）。論文は 2026-10-19 に Crossref で題名・著者・年を確かめた。
  // Bennett 1994 は本文（カンザス大学自然史博物館の紀要の PDF）を読んだ
  amnhPteranodon: {
    label: "アメリカ自然史博物館 2024",
    title: "It's a bird! It's a plane! It's… a dinosaur? Nope to all of the above（2024年3月1日）",
    where: "American Museum of Natural History",
    url: "https://tumblr.amnh.org/post/743784061262315520/its-a-bird-its-a-plane-its-a-dinosaur-nope",
  },
  kuStateFossils2014: {
    label: "カンザス大学 2014",
    title: "Kansas designates two official state fossils（2014年4月9日）",
    where: "KU News, University of Kansas",
    url: "https://news.ku.edu/2014/04/09/kansas-designates-two-official-state-fossils",
  },
  bennett1994: {
    label: "Bennett 1994",
    title: "Taxonomy and systematics of the Late Cretaceous pterosaur Pteranodon (Pterosauria, Pterodactyloidea)",
    where: "Occasional Papers of the Natural History Museum, The University of Kansas 169",
    url: "https://archive.org/details/biostor-227",
  },
  bennett1992: {
    label: "Bennett 1992",
    title: "Sexual dimorphism of Pteranodon and other pterosaurs, with comments on cranial crests",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1080/02724634.1992.10011472",
  },
  bennett1997: {
    label: "Bennett 1997",
    title: "Terrestrial locomotion of pterosaurs: a reconstruction based on Pteraichnus trackways",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1080/02724634.1997.10010957",
  },
  wittonHabib2010: {
    label: "Witton & Habib 2010",
    title: "On the size and flight diversity of giant pterosaurs, the use of birds as pterosaur analogues and comments on pterosaur flightlessness",
    where: "PLoS ONE",
    url: "https://doi.org/10.1371/journal.pone.0013982",
  },
  jensen2024: {
    label: "Jensen ら 2024",
    title: "Universal wing- and fin-beat frequency scaling",
    where: "PLOS ONE",
    url: "https://doi.org/10.1371/journal.pone.0303834",
  },
  yang2019: {
    label: "Yang ら 2019",
    title: "Pterosaur integumentary structures with complex feather-like branching",
    where: "Nature Ecology & Evolution",
    url: "https://doi.org/10.1038/s41559-018-0728-7",
  },

  // --- 時代
  icsChart: {
    label: "国際層序委員会 v2026/06",
    title: "International Chronostratigraphic Chart（国際年代層序表）v2026/06",
    where: "International Commission on Stratigraphy（Cohen ら 2025, updated）",
    url: "https://stratigraphy.org/ICSchart/ChronostratChart2026-06.pdf",
  },
  tholt2025: {
    label: "Tholt ら 2025",
    title: "A Case Study of Maximum Depositional Ages from Terrestrial Sandstones near the Cretaceous—Paleogene Transition, Western Williston Basin, USA",
    where: "Geochronology, Thermochronology and Time Scale Research",
    url: "https://www.sciltp.com/journals/gttsr/articles/2608004827",
  },
  nhmStegosaurus: {
    // ティラノのページ（nhmTrex）と同じ文に並ぶので、名前で見分けられるようにする
    label: "ロンドン自然史博物館（ステゴサウルス）",
    title: "Stegosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/stegosaurus.html",
  },
  smithsonianHomoSapiens: {
    label: "スミソニアン博物館",
    title: "Homo sapiens（Human Origins）",
    where: "Smithsonian National Museum of Natural History",
    url: "https://humanorigins.si.edu/evidence/human-fossils/species/homo-sapiens",
  },

  // --- 同じ時代・同じ場所の仲間（ティラノとトリケラトプスが出会っていた根拠）
  berkeleyBite1996: {
    label: "カリフォルニア大学バークレー校 1996",
    title: "Nibbling Triceratops（1996年9月11日）",
    where: "Berkeleyan, University of California, Berkeley",
    url: "https://newsarchive.berkeley.edu/news/berkeleyan/1996/0911/chomp.html",
  },
  ericksonBiteForce1996: {
    label: "Erickson ら 1996",
    title: "Bite-force estimation for Tyrannosaurus rex from tooth-marked bones",
    where: "Nature",
    url: "https://doi.org/10.1038/382706a0",
  },
  happ2008: {
    label: "Happ 2008（フロリダ自然史博物館の紹介）",
    title: "An analysis of predator-prey behavior in a head-to-head encounter between Tyrannosaurus rex and Triceratops（『Tyrannosaurus rex, the Tyrant King』の章）",
    where: "Florida Museum of Natural History（紹介のページ）",
    url: "https://www.floridamuseum.ufl.edu/fossilproject/blog/featured-fossil-triceratops-vs-tyrannosaurus",
  },

  // --- トゥー・メディスン層・マイアサウラ・エイニオサウルス（2026-10-21 に Crossref で題名・著者・年を、
  // Crossref・OpenAlex の要旨か本文で中身を確かめた。Paul 2010 だけは例外。下のコメント）
  rogers2024: {
    label: "Rogers ら 2024",
    title: "Updating the Upper Cretaceous (Campanian) Two Medicine Formation of Montana: Lithostratigraphic revisions, new CA-ID-TIMS U-Pb ages, and a calibrated framework for dinosaur occurrences",
    where: "Geological Society of America Bulletin",
    url: "https://doi.org/10.1130/b37498.1",
  },
  rogers1990: {
    label: "Rogers 1990",
    title: "Taphonomy of three dinosaur bone beds in the Upper Cretaceous Two Medicine Formation of northwestern Montana: evidence for drought-related mortality",
    where: "PALAIOS",
    url: "https://doi.org/10.2307/3514834",
  },
  chinGill1996: {
    label: "Chin & Gill 1996",
    title: "Dinosaurs, dung beetles, and conifers: participants in a Cretaceous food web",
    where: "PALAIOS",
    url: "https://doi.org/10.2307/3515235",
  },
  chin2007: {
    label: "Chin 2007",
    title: "The paleobiological implications of herbivorous dinosaur coprolites from the Upper Cretaceous Two Medicine Formation of Montana: why eat wood?",
    where: "PALAIOS",
    url: "https://doi.org/10.2110/palo.2006.p06-087r",
  },
  nhmMaiasaura: {
    label: "ロンドン自然史博物館（マイアサウラ）",
    title: "Maiasaura（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/maiasaura.html",
  },
  nhmGoodParents: {
    label: "ロンドン自然史博物館（恐竜の子育て）",
    title: "Were dinosaurs good parents?",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/were-dinosaurs-good-parents.html",
  },
  hornerMakela1979: {
    label: "Horner & Makela 1979",
    title: "Nest of juveniles provides evidence of family structure among dinosaurs",
    where: "Nature",
    url: "https://doi.org/10.1038/282296a0",
  },
  woodward2015: {
    label: "Woodward ら 2015",
    title: "Maiasaura, a model organism for extinct vertebrate population biology: a large sample statistical assessment of growth dynamics and survivorship",
    where: "Paleobiology",
    url: "https://doi.org/10.1017/pab.2015.19",
  },
  mcfeeters2021: {
    label: "McFeeters ら 2021",
    title: "Ontogeny and variation in the skull roof and braincase of Maiasaura peeblesorum from the Two Medicine Formation of Montana, U.S.A.",
    where: "Acta Palaeontologica Polonica",
    url: "https://doi.org/10.4202/app.00698.2019",
  },
  bert2025: {
    label: "Bert ら 2025",
    title: "Neonatal state and degree of necessity for parental care in Maiasaura based on inferred neonatal metabolic rates",
    where: "Scientific Reports",
    url: "https://doi.org/10.1038/s41598-025-06282-5",
  },
  nhmEiniosaurus: {
    label: "ロンドン自然史博物館（エイニオサウルス）",
    title: "Einiosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/einiosaurus.html",
  },
  sampson1995: {
    label: "Sampson 1995",
    title: "Two new horned dinosaurs from the Upper Cretaceous Two Medicine Formation of Montana; with a phylogenetic analysis of the Centrosaurinae (Ornithischia: Ceratopsidae)",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1080/02724634.1995.10011259",
  },
  wilsonScannella2021: {
    label: "Wilson & Scannella 2021",
    title: "Comparative cranial osteology of subadult eucentrosauran ceratopsid dinosaurs from the Two Medicine Formation, Montana, indicates sequence of ornamentation development and complex supraorbital ontogenetic change",
    where: "Acta Palaeontologica Polonica",
    url: "https://doi.org/10.4202/app.00797.2020",
  },
  knapp2018: {
    label: "Knapp ら 2018",
    title: "Patterns of divergence in the morphology of ceratopsian dinosaurs: sympatry is not a driver of ornament evolution",
    where: "Proceedings of the Royal Society B",
    url: "https://doi.org/10.1098/rspb.2018.0312",
  },
  // 本（図鑑）。ISBN で本があることは確かめたが、エイニオサウルスの体長 4.5m・体重 1.3トンは
  // Wikipedia に引用された値で、本のページは見ていない（孫引き）
  paul2010: {
    label: "Paul 2010",
    title: "The Princeton Field Guide to Dinosaurs（ISBN 9780691137209）",
    where: "Princeton University Press",
    url: "https://openlibrary.org/isbn/9780691137209",
  },

  // --- モリソン層の2種（ステゴサウルス・アロサウルス。2026-10-22。docs/morrison.md）
  // 論文は Crossref で題名・著者・年を、OpenAlex か PubMed か掲載誌のページで要旨を確かめた
  nhmAllosaurus: {
    label: "ロンドン自然史博物館（アロサウルス）",
    title: "Allosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/allosaurus.html",
  },
  npsMorrison: {
    label: "アメリカ国立公園局（恐竜国定公園）",
    title: "Morrison Formation",
    where: "Dinosaur National Monument, National Park Service",
    url: "https://www.nps.gov/dino/learn/nature/morrison-formation.htm",
  },
  trujilloKowallis2015: {
    label: "Trujillo & Kowallis 2015",
    title: "Recalibrated legacy 40Ar/39Ar ages for the Upper Jurassic Morrison Formation, Western Interior, U.S.A.",
    where: "Geology of the Intermountain West",
    url: "https://doi.org/10.31711/giw.v2.pp1-8",
  },
  turnerPeterson2004: {
    label: "Turner & Peterson 2004",
    title: "Reconstruction of the Upper Jurassic Morrison Formation extinct ecosystem—a synthesis",
    where: "Sedimentary Geology",
    url: "https://doi.org/10.1016/j.sedgeo.2004.01.009",
  },
  parrish2004: {
    label: "Parrish ら 2004",
    title: "Jurassic \"savannah\"—plant taphonomy and climate of the Morrison Formation (Upper Jurassic, Western USA)",
    where: "Sedimentary Geology",
    url: "https://pubs.usgs.gov/publication/70027238",
  },
  maidment2015: {
    label: "Maidment ら 2015",
    title: "The Postcranial Skeleton of an Exceptionally Complete Individual of the Plated Dinosaur Stegosaurus stenops",
    where: "PLOS ONE",
    url: "https://doi.org/10.1371/journal.pone.0138352",
  },
  brassey2015: {
    label: "Brassey ら 2015",
    title: "Body mass estimates of an exceptionally complete Stegosaurus",
    where: "Biology Letters",
    url: "https://doi.org/10.1098/rsbl.2014.0984",
  },
  farlow1976: {
    label: "Farlow ら 1976",
    title: "Plates of the Dinosaur Stegosaurus: Forced Convection Heat Loss Fins?",
    where: "Science",
    url: "https://doi.org/10.1126/science.192.4244.1123",
  },
  main2005: {
    label: "Main ら 2005",
    title: "The evolution and function of thyreophoran dinosaur scutes: implications for plate function in stegosaurs",
    where: "Paleobiology",
    url: "https://doi.org/10.1666/0094-8373(2005)031[0291:TEAFOT]2.0.CO;2",
  },
  // 本の章。本は見ていない。内容（アロサウルスのしっぽの骨の傷）は、この章を引用した Mallison 2011 の本文で確かめた
  carpenter2005: {
    label: "Carpenter ら 2005",
    title: "Evidence for predator-prey relationships: examples for Allosaurus and Stegosaurus（The Carnivorous Dinosaurs の章。ISBN 9780253345394）",
    where: "Indiana University Press",
    url: "https://openlibrary.org/isbn/9780253345394",
  },
  mallison2011: {
    label: "Mallison 2011",
    title: "Defense capabilities of Kentrosaurus aethiopicus Hennig, 1915",
    where: "Palaeontologia Electronica",
    url: "https://palaeo-electronica.org/2011_2/255/index.html",
  },
  hanna2002: {
    label: "Hanna 2002",
    title: "Multiple injury and infection in a sub-adult theropod dinosaur Allosaurus fragilis with comparisons to allosaur pathology in the Cleveland-Lloyd Dinosaur Quarry Collection",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1671/0272-4634(2002)022[0076:MIAIIA]2.0.CO;2",
  },
  rayfield2001: {
    label: "Rayfield ら 2001",
    title: "Cranial design and function in a large theropod dinosaur",
    where: "Nature",
    url: "https://doi.org/10.1038/35059070",
  },
  chureLoewen2020: {
    label: "Chure & Loewen 2020",
    title: "Cranial anatomy of Allosaurus jimmadseni, a new species from the lower part of the Morrison Formation",
    where: "PeerJ",
    url: "https://doi.org/10.7717/peerj.7803",
  },
  hendrickx2022: {
    label: "Hendrickx ら 2022",
    title: "Morphology and distribution of scales, dermal ossifications, and other non-feather integumentary structures in non-avialan theropod dinosaurs",
    where: "Biological Reviews",
    url: "https://doi.org/10.1111/brv.12829",
  },
  blmJurassicNM: {
    label: "アメリカ国土管理局",
    title: "Utah - Jurassic National Monument（クリーブランド・ロイドの恐竜の採掘場）",
    where: "Bureau of Land Management",
    url: "https://www.blm.gov/programs/national-conservation-lands/utah/jurassic-national-monument",
  },
  popsciApex2024: {
    label: "Popular Science 2024",
    title: "Stegosaurus 'Apex' sold for nearly $45 million to a billionaire（2024年7月18日）",
    where: "Popular Science",
    url: "https://www.popsci.com/science/stegosaurus-skeleton-sale/",
  },

  // --- 三畳紀の2種（コエロフィシス・プラテオサウルス。2026-10-24。docs/triassic.md）
  // 論文は Crossref で題名・著者・年を、OpenAlex か掲載誌のページで要旨を確かめた
  nhmCoelophysis: {
    label: "ロンドン自然史博物館（コエロフィシス）",
    title: "Coelophysis（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/coelophysis.html",
  },
  nhmPlateosaurus: {
    label: "ロンドン自然史博物館（プラテオサウルス）",
    title: "Plateosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/plateosaurus.html",
  },
  schwartzGillette1994: {
    label: "Schwartz & Gillette 1994",
    title: "Geology and taphonomy of the Coelophysis quarry, Upper Triassic Chinle Formation, Ghost Ranch, New Mexico",
    where: "Journal of Paleontology",
    url: "https://doi.org/10.1017/s0022336000026718",
  },
  bugosMcDavid2024: {
    label: "Bugos & McDavid 2024",
    title: "Juvenile skulls of Coelophysis bauri from Ghost Ranch, New Mexico",
    where: "Acta Palaeontologica Polonica",
    url: "https://doi.org/10.4202/app.01085.2023",
  },
  nesbitt2006: {
    label: "Nesbitt ら 2006",
    title: "Prey choice and cannibalistic behaviour in the theropod Coelophysis",
    where: "Biology Letters",
    url: "https://doi.org/10.1098/rsbl.2006.0524",
  },
  mallison2010: {
    label: "Mallison 2010",
    title: "The Digital Plateosaurus I: Body Mass, Mass Distribution and Posture Assessed Using CAD and CAE on a Digitally Mounted Complete Skeleton",
    where: "Palaeontologia Electronica",
    url: "https://palaeo-electronica.org/2010_2/198/index.html",
  },
  reissMallison2014: {
    label: "Reiss & Mallison 2014",
    title: "Motion range of the manus of Plateosaurus engelhardti",
    where: "Palaeontologia Electronica",
    url: "https://palaeo-electronica.org/content/2014/692-plateo-hand",
  },
  // 要旨は取れなかった。「重いプラテオサウルスがぬかるみにはまった」という内容は、Schaeffer ら 2024 の本文と、ほかの紹介で確かめた
  sander1992: {
    label: "Sander 1992",
    title: "The Norian Plateosaurus bonebeds of central Europe and their taphonomy",
    where: "Palaeogeography, Palaeoclimatology, Palaeoecology",
    url: "https://doi.org/10.1016/0031-0182(92)90100-J",
  },
  sanderKlein2005: {
    label: "Sander & Klein 2005",
    title: "Developmental Plasticity in the Life History of a Prosauropod Dinosaur",
    where: "Science",
    url: "https://doi.org/10.1126/science.1120125",
  },
  schaeffer2024: {
    label: "Schaeffer ら 2024",
    title: "Paleobiological implications of chevron pathology in the sauropodomorph Plateosaurus trossingensis from the Upper Triassic of SW Germany",
    where: "PLOS ONE",
    url: "https://doi.org/10.1371/journal.pone.0306819",
  },

  // --- ゴースト・ランチのワニの側の仲間（エフィギア・ヘスペロスクス。2026-11-04。docs/ghost-ranch.md）。
  // 論文は Crossref で題名・著者・年を確かめた。中身は要旨と紹介記事で確かめた（本文は読んでいない）
  nesbittNorell2006: {
    label: "Nesbitt & Norell 2006",
    title: "Extreme convergence in the body plans of an early suchian (Archosauria) and ornithomimid dinosaurs (Theropoda)",
    where: "Proceedings of the Royal Society B",
    url: "https://doi.org/10.1098/rspb.2005.3426",
  },
  nesbitt2007: {
    label: "Nesbitt 2007",
    title: "The anatomy of Effigia okeeffeae (Archosauria, Suchia), theropod-like convergence, and the distribution of related taxa",
    where: "Bulletin of the American Museum of Natural History",
    url: "https://doi.org/10.1206/0003-0090(2007)302[1:TAOEOA]2.0.CO;2",
  },
  nbcEffigia2006: {
    label: "AP通信 2006",
    title: "Crocodile ancestor found in museum basement",
    where: "NBC News（Associated Press）",
    url: "https://www.nbcnews.com/id/wbna11023757",
  },
  bestwick2021: {
    label: "Bestwick ら 2021",
    title: "Cranial functional morphology of the pseudosuchian Effigia and implications for its ecological role in the Triassic",
    where: "The Anatomical Record",
    url: "https://doi.org/10.1002/ar.24827",
  },
  clark2000: {
    label: "Clark ら 2000",
    title: "A new specimen of Hesperosuchus agilis from the Upper Triassic of New Mexico and the interrelationships of basal crocodylomorph archosaurs",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1671/0272-4634(2000)020[0683:ANSOHA]2.0.CO;2",
  },
  margulisOhnuma2026: {
    label: "Margulis-Ohnuma ら 2026",
    title: "A short-snouted 'sphenosuchian' with unusual feeding anatomy demonstrates that ecological specialization occurred early in crocodylomorph evolution",
    where: "Proceedings of the Royal Society B",
    url: "https://doi.org/10.1098/rspb.2026.0130",
  },

  // --- 白亜紀の終わりの2種（アンキロサウルス・オルニトミムス。2026-10-25。docs/maastrichtian.md）。
  // 論文は Crossref で題名・著者・年を確かめ、中身は本文（Arbour & Mallon 2017 は CC BY の PDF）か要旨で確かめた
  nhmAnkylosaurus: {
    label: "ロンドン自然史博物館（アンキロサウルス）",
    title: "Ankylosaurus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/ankylosaurus.html",
  },
  nhmOrnithomimus: {
    label: "ロンドン自然史博物館（オルニトミムス）",
    title: "Ornithomimus（Dino Directory）",
    where: "Natural History Museum, London",
    url: "https://www.nhm.ac.uk/discover/dino-directory/ornithomimus.html",
  },
  arbourMallon2017: {
    label: "Arbour & Mallon 2017",
    title: "Unusual cranial and postcranial anatomy in the archetypal ankylosaur Ankylosaurus magniventris",
    where: "FACETS",
    url: "https://doi.org/10.1139/facets-2017-0063",
  },
  arbour2009: {
    label: "Arbour 2009",
    title: "Estimating Impact Forces of Tail Club Strikes by Ankylosaurid Dinosaurs",
    where: "PLoS ONE",
    url: "https://doi.org/10.1371/journal.pone.0006738",
  },
  arbour2022: {
    label: "Arbour ら 2022",
    title: "Palaeopathological evidence for intraspecific combat in ankylosaurid dinosaurs",
    where: "Biology Letters",
    url: "https://doi.org/10.1098/rsbl.2022.0404",
  },
  // よろいの恐竜（ノドサウルスの仲間）ボレアロペルタの色。アンキロサウルスの色を決める手がかりにした
  brown2017: {
    label: "Brown ら 2017",
    title: "An Exceptionally Preserved Three-Dimensional Armored Dinosaur Reveals Insights into Coloration and Cretaceous Predator-Prey Dynamics",
    where: "Current Biology",
    url: "https://doi.org/10.1016/j.cub.2017.06.071",
  },
  // ヘル・クリーク層の恐竜の骨格を数えた調べ（経営モードの発掘で出る割合にも使っていた。archive/manage-mode/economy.ts）
  horner2011: {
    label: "Horner ら 2011",
    title: "Dinosaur Census Reveals Abundant Tyrannosaurus and Rare Ontogenetic Stages in the Upper Cretaceous Hell Creek Formation (Maastrichtian), Montana, USA",
    where: "PLoS ONE",
    url: "https://doi.org/10.1371/journal.pone.0016574",
  },
  zelenitsky2012: {
    label: "Zelenitsky ら 2012",
    title: "Feathered Non-Avian Dinosaurs from North America Provide Insight into Wing Origins",
    where: "Science",
    url: "https://doi.org/10.1126/science.1225376",
  },
  vanDerReest2016: {
    label: "van der Reest ら 2016",
    title: "A densely feathered ornithomimid (Dinosauria: Theropoda) from the Upper Cretaceous Dinosaur Park Formation, Alberta, Canada",
    where: "Cretaceous Research",
    url: "https://doi.org/10.1016/j.cretres.2015.10.004",
  },
  claessensLoewen2015: {
    label: "Claessens & Loewen 2015",
    title: "A redescription of Ornithomimus velox Marsh, 1890 (Dinosauria, Theropoda)",
    where: "Journal of Vertebrate Paleontology",
    url: "https://doi.org/10.1080/02724634.2015.1034593",
  },
  barrett2005: {
    label: "Barrett 2005",
    title: "The diet of ostrich dinosaurs (Theropoda: Ornithomimosauria)",
    where: "Palaeontology",
    url: "https://doi.org/10.1111/j.1475-4983.2005.00448.x",
  },
  // 地層の年代と環境（学会の要旨。本文の論文 Eberth & Braman 2012 は要旨だけ読んだので、くわしい数字はこちらを使う）
  eberth2010: {
    label: "Eberth 2010",
    title: "A Revised Stratigraphic Architecture and History for the Horseshoe Canyon Formation (Upper Cretaceous), Southern Alberta Plains",
    where: "GeoCanada 2010（学会の要旨）",
    url: "https://old.cseg.ca/assets/files/resources/abstracts/2010/0699_GC2010_A_Revised_Stratigraphic_Architecture.pdf",
  },
  currie2010: {
    label: "Currie 2010",
    title: "Dinosaur Provincial Park, One of the Greatest Outdoor Laboratories for Understanding Late Cretaceous Ecosystems",
    where: "GeoCanada 2010（学会の要旨）",
    url: "https://old.cseg.ca/assets/files/resources/abstracts/2010/0875_GC2010_Dinosaur_Prov_Park_Understanding_Late_Cretaceous_Ecosystems.pdf",
  },
  // 体重の一次資料（Paul 2010 の本）は手元で確かめられなかったので、同じ値を書いている百科事典を出典にした
  canEncOrnithomimus: {
    label: "カナダ百科事典",
    title: "Ornithomimus",
    where: "The Canadian Encyclopedia",
    url: "https://www.thecanadianencyclopedia.ca/en/article/ornithomimus",
  },

  // --- 復元の話（どの恐竜にも当てはまる）
  allentoft2012: {
    label: "Allentoft ら 2012",
    title: "The half-life of DNA in bone: measuring decay kinetics in 158 dated fossils",
    where: "Proceedings of the Royal Society B",
    url: "https://doi.org/10.1098/rspb.2012.1745",
  },
  // --- ダコタラプトル（2026-11-29 に検索で題名・雑誌・DOI を確かめた）
  depalma2015: {
    label: "DePalma ら 2015",
    title: "The First Giant Raptor (Theropoda: Dromaeosauridae) from the Hell Creek Formation",
    where: "Paleontological Contributions 14",
    url: "https://doi.org/10.17161/paleo.1808.18764",
  },
  depalma2016: {
    label: "DePalma ら 2016（訂正）",
    title: "Corrigendum to: The First Giant Raptor (Theropoda: Dromaeosauridae) from the Hell Creek Formation",
    where: "Paleontological Contributions 16",
    url: "https://doi.org/10.17161/1808.22120",
  },
  arbour2016: {
    label: "Arbour ら 2016",
    title: "The furculae of the dromaeosaurid dinosaur Dakotaraptor steini are trionychid turtle entoplastra",
    where: "PeerJ",
    url: "https://doi.org/10.7717/peerj.1691",
  },
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
