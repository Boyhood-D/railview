// Coaches of the SBB trains, from the open lists "rollmaterial" (seats and equipment) and "jahresformation" (blocks) of data.sbb.ch.
// See web/coaches.js for the order of the fields. Toilets are not in these lists: -1 means not published, see docs/DATA.md.
const coach=(type,first,second,metres,{chair=0,bikes=0,food=0,wc=-1,family=0,business=0,quiet=0}={})=>[type,first,second,chair,bikes,food,wc,family,business,metres,quiet];
export const coaches={
  // IC2000
  a2000:coach(1,86,0,26.8,{wc:1}),ad2000:coach(1,61,0,26.8,{chair:4,business:1,wc:2}),as2000:coach(1,68,0,26.8,{chair:3,wc:2}),
  b2000:coach(2,0,126,26.8,{wc:1}),bv2000:coach(2,0,114,26.8,{bikes:1,wc:1}),br2000:coach(2,0,67,26.8,{food:1}),wr2000:coach(2,0,20,26.8,{food:1}),bt2000:coach(2,0,59,26.8,{bikes:1,family:1,wc:1}),
  // EW IV and EuroCity coaches
  a4:coach(1,60,0,26.4),as4:coach(1,46,0,26.4,{business:1}),b4:coach(2,0,86,26.4,{chair:2,bikes:1}),bt4:coach(2,0,47,26.4,{bikes:1}),
  apm:coach(1,60,0,26.4),pano:coach(1,54,0,26.4),bpm:coach(2,0,76,26.4),bpmv:coach(2,0,76,26.4,{bikes:1}),wrm:coach(0,0,0,26.4,{food:1}),
  // ICN
  n1:coach(2,0,70,27.2,{bikes:1}),n3:coach(2,0,93,26.9),n4:coach(1,24,0,26.9,{food:1}),n5:coach(1,60,0,26.9,{chair:4,wc:2}),n6:coach(1,41,0,26.9,{business:1}),n2:coach(2,0,66,27.2,{bikes:1}),
  // Giruno
  g1:coach(2,0,54,22.3,{wc:0}),g2:coach(1,34,0,22.3,{wc:0,quiet:1}),g3:coach(1,31,0,17.5,{business:1,wc:1}),g4:coach(1,37,0,17.5,{wc:0}),g5:coach(1,15,0,17.5,{chair:2,wc:2}),g6:coach(0,0,0,17.5,{food:1,wc:0}),
  g7:coach(2,0,32,17.5,{chair:2,wc:2}),g8:coach(2,0,60,17.5,{family:1,wc:0}),g9:coach(2,0,40,17.5,{wc:1}),g10:coach(2,0,54,17.5,{bikes:1,wc:0}),g11:coach(2,0,48,17.5,{wc:1}),
  // Astoro
  e1:coach(1,44,0,28.2),e7:coach(1,54,0,26.2),e6:coach(1,6,0,26.2,{food:1}),e3:coach(2,0,78,26.2),e2:coach(2,0,62,28.2),
  // FV-Dosto
  d1:coach(1,41,0,25.6),d1r:coach(1,46,0,25.6),d1s:coach(1,47,0,25.6),d2:coach(2,0,71,25.6),d2r:coach(2,0,79,25.6),d3:coach(2,0,109,24.9),d3s:coach(2,0,95,24.9),d4:coach(2,0,105,24.9),d5:coach(2,0,99,24.9),d6:coach(2,0,17,24.9,{food:1}),d7:coach(1,68,0,24.9),d8:coach(1,67,0,24.9),
  // S-Bahn and regional trains: the lists give no seats for each coach
  z1:coach(1,74,0,25),z2:coach(2,0,0,25,{chair:2}),z3:coach(2,0,0,25),
  p1:coach(2,0,98,26.8,{chair:1}),p2:coach(3,81,34,26.8,{bikes:1}),p3:coach(2,0,132,26.8),h1:coach(2,0,132,26.8),h2:coach(3,81,33,26.8,{bikes:1}),
  k1:coach(2,0,0,25),k3:coach(3,0,0,25),k5:coach(1,0,0,25),
  o1:coach(2,0,48,25,{bikes:1}),o2:coach(2,0,60,25,{chair:2}),o3:coach(3,24,32,25,{bikes:1}),
  f1:coach(2,0,0,18.5),f2:coach(3,0,0,18.5),f3:coach(2,0,0,18.5,{chair:1}),f6:coach(3,0,0,17.7),f7:coach(2,0,0,17.7),f8:coach(2,0,0,17.7,{chair:1}),
  // Railjet, TGV and ICE
  j1:coach(1,0,0,26.5,{business:1,wc:1}),j2:coach(1,0,0,26.5,{wc:1}),j3:coach(1,0,0,26.5,{food:1,chair:3,wc:1}),j4:coach(2,0,0,26.5,{wc:1}),
  t1:coach(1,0,0,20),t2:coach(2,0,0,20),t3:coach(0,0,0,20,{food:1})
};
const list=text=>text.split(' ').flatMap(name=>{const [,count,key]=name.match(/^(?:(\d)x)?(\w+)$/);return Array(Number(count??1)).fill(key);});
const flirt=list('f1 f3 f1 f2'),flirt6=list('f6 2xf8 2xf7 f6'),dosto6=list('k1 k3 2xk1 k3 k1');
// Toilets of a whole set, for the types whose documents do not say in which coach they are.
export const toilets={'RABe511-SBZ-L':2,'RABe511(ETCS/FR)':2,RABe512:5};
// Name of a block in "jahresformation" → its coaches. A locomotive has none. Trains with a block missing here show no coaches.
export const formations={
  Re460:[],Re420:[],'Re420-ETCS':[],'BR1116(ÖBB)':[],'BR193(NS)':[],'DB: BR101':[],
  'Re460 AD 2A WRB 3B B(2E/Velo) Bt(2E)Fam':list('ad2000 2xa2000 wr2000 3xb2000 bv2000 bt2000'),
  'Re460 AD 2A WRB 2B B(2E/Velo) Bt(2E)Fam':list('ad2000 2xa2000 wr2000 2xb2000 bv2000 bt2000'),
  'Re460 AD(2E) A(2E) 4B(2E) Bt(2E)Fam':list('ad2000 a2000 4xb2000 bt2000'),
  'Re460 AD(2E) 2A(2E) 5B(2E) Bt(2E)Fam':list('ad2000 2xa2000 5xb2000 bt2000'),
  'Re460 AD(2E)2A(2E)BR(2E)3B(2E) Bt(2E)Fam':list('ad2000 2xa2000 br2000 3xb2000 bt2000'),
  'Re460 AD(2E) A(2E) BR(2E)3B(2E)Bt(2E)Fam':list('ad2000 a2000 br2000 3xb2000 bt2000'),
  'Re460 AS(2E) A(2E) B(2E) 3B4 Bt4(GBT/V)':list('as2000 a2000 b2000 3xb4 bt4'),
  'Re460 B2E AS2E A4(hp) Bpm61V 4B4LBT Bt4':list('b2000 as2000 a4 bpmv 4xb4 bt4'),
  'Re460 A4hp A4 Apm Bpm61 4B4 Bt4(LBT)':list('2xa4 apm bpm 4xb4 bt4'),
  'Re460 A4(hp) 3Apm61 Bpm61 3B4 Bt4 (LBT)':list('a4 3xapm bpm 3xb4 bt4'),
  'Re460 A4(hp) A4 WR Bpm61 3B4(LBT) Bt4(V)':list('2xa4 wrm bpm 3xb4 bt4'),
  'Re460 A4(hp) A4 Bpm61 4B4(LBT) Bt4 (GBT)':list('2xa4 bpm 4xb4 bt4'),
  'Re460A4(hp) 2Apm 2Bpm B4 2B4(78) Bt4(G/V':list('a4 2xapm 2xbpm 3xb4 bt4'),
  'A4(LBT/hp) Bpm61 2B4(LBT) Bt4':list('a4 bpm 2xb4 bt4'),
  'A4(LBT) 2B4(LBT)':list('a4 2xb4'),'A4(LBT) B4(LBT) Bpm61(Velo)':list('a4 b4 bpmv'),'A4(LBT) B4(LBT) Bt4(GBT/Velo)':list('a4 b4 bt4'),'A4(LBT)':list('a4'),
  'B4(LBT) Bt4':list('b4 bt4'),'B4(LBT)':list('b4'),'2B4(LBT)':list('2xb4'),'2A4(LBT) Bpm61 Bt4':list('2xa4 bpm bt4'),
  'Bpm61(Velo) B4(LBT) Bt4':list('bpmv b4 bt4'),'Bpm61(Velo) 2B4(LBT) Bt4(GBT/Velo)':list('bpmv 2xb4 bt4'),
  Bpm61:list('bpm'),'3Bpm61':list('3xbpm'),Apm61:list('apm'),'3Apm61 B4(LBT)':list('3xapm b4'),'Apm61(GBT) Bpm61(GBT/Velo) Bt4(GBT)':list('apm bpmv bt4'),
  'Apm61 Apm(Pano) WRm61 2Bpm61 Bpm61(Velo)':list('apm pano wrm 2xbpm bpmv'),'Apm61 1 Bpm61(Velo) 4 Bpm61':list('apm bpmv 4xbpm'),
  'ICN: Bt B WRA A AD B Bt':list('n1 n3 n4 n5 n6 n3 n2'),
  RABe501:list('g2 g3 g4 g5 g6 g7 g8 g9 g10 g11 g1'),
  RABe503:list('e1 e7 e6 3xe3 e2'),'ETR610-TI':list('e1 e7 e6 3xe3 e2'),
  RABDe502_IC:list('d1 d8 d7 d6 d5 d4 d3 d2'),'RABe502_IR-L':list('d1r d8 d7 d5 d3 d4 d3 d2r'),RABe502_IR:list('d1s d3 d3s d2r'),
  RABe514:list('z1 z2 2xz3'),'DPZ+:Re450+ B-NDW AB+ Bt+':list('p1 p2 p3'),'DPZ-HVZ: Re420-B-AB-B':list('h1 h2 h1'),
  'RABe511-SBZ-L':dosto6,'RABe511(ETCS/FR)':dosto6,RABe512:list('k1 k1 k3 k5 k1 k1'),
  'RBDe B ABt-CH (Domino)':list('o1 o2 o3'),'RBDe(AK) B ABt-CH(AK) (Domino)':list('o1 o2 o3'),'RBDe B ABt-CH (Domino)-ETCS':list('o1 o2 o3'),'RBDe 2B ABt-CH (Domino)':list('o1 2xo2 o3'),'RBDe ABt-CH (Domino)':list('o1 o3'),
  'RABe523-VD':flirt,'RABe523-FV':flirt,RABe523:flirt,'RABe523-TRN':flirt,'RABe523-ETCS':flirt,RABe522:flirt,'RABe522-LEX':flirt,RABe521:flirt,RABe524:flirt,'RABe524-L':flirt6,'RABe524-L-CBT':flirt6,
  'ÖBB: Afmpz Ampz Arbmpz 4Bmpz Tf1116':list('j1 j2 j3 4xj4'),
  'TGV-2N2: 2ET 4B WR 3A':list('4xt2 t3 3xt1')
};
