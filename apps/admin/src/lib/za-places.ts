// South Africa's towns and suburbs for the map points (impact reporting IR-35, IR-7b2b2).
// Made by scripts/za-places.py from the GeoNames ZA extract (CC BY 4.0, geonames.org):
// every populated place with its province and centre on the province map's own viewBox,
// rounded to a whole map pixel (about 3 km). Names are lower case without accents or
// punctuation. A line is province|name|x|y, the province an index into ZA_PLACE_PROVINCES;
// places with one name in one province come in the order to choose them without a city.
export const ZA_PLACES_CREDIT = 'Places: GeoNames (geonames.org), CC BY 4.0';

export const ZA_PLACE_PROVINCES: readonly string[] = [
  'Eastern Cape',
  'Free State',
  'Gauteng',
  'KwaZulu-Natal',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Northern Cape',
  'Western Cape',
];

export const ZA_PLACES = `
0|aandenk|335|399
0|aarbossiesplaat|356|376
0|aasvoelkop|332|398
0|abelsruhe|336|371
0|aberdeen|279|430
0|aberdour|348|407
0|adcock|333|490
0|addo|337|474
0|adelaide|359|440
0|adendorp|297|423
0|afzondering|454|336
0|afzondering|455|335
0|agnes|386|398
0|agnes rest|385|398
0|airlie|337|395
0|alderley|449|415
0|alexandria|363|479
0|alfalfa|359|379
0|algoapark|333|489
0|alice|378|443
0|alicedale|352|465
0|alicedale|344|389
0|aliwal north|374|357
0|all saints|422|396
0|all saints nek|422|397
0|allemanskraal|287|461
0|allemansvlei|343|390
0|allendale|358|399
0|almondale|412|453
0|aloma|344|478
0|alpha 1|361|366
0|alpha 2|370|367
0|altyre|344|370
0|alva|367|387
0|amacwera|463|374
0|amajola|468|390
0|amalinda|384|363
0|amalinda|415|451
0|amana|357|354
0|amanzi|331|481
0|amsterdam|335|396
0|amsterdamhoek|335|487
0|andrieskraal|301|483
0|ann shaw|384|445
0|annawater|378|394
0|annesville|463|372
0|annex kilvorskull|346|391
0|anniedale|341|397
0|annyama|438|363
0|antelope park|428|362
0|anthonys kraal|279|470
0|apieskraal|287|477
0|arcadia|417|452
0|argyle|380|440
0|armistice|370|462
0|armmansvriend|299|479
0|arthurs seat|346|396
0|artmor|360|397
0|askeaton|401|396
0|assegaairivier|360|469
0|aston bay|309|496
0|audie|429|442
0|avalon|422|442
0|avilion|363|394
0|avondrust|340|375
0|avondrust|350|354
0|aylesby|360|356
0|b k mond 2|365|409
0|baca|460|395
0|bacela|444|409
0|badi|444|421
0|bailey|374|402
0|bakaneni|436|428
0|bakeni|443|401
0|bakenshoek|363|394
0|bakenskop|362|406
0|bakkraal|371|369
0|bakubha|466|365
0|balasi|475|373
0|balasi|400|445
0|balatsi|438|381
0|balcraig|369|467
0|balfour|373|433
0|balinguile|337|395
0|balmoral|374|394
0|bamboeshoek|361|395
0|bamboeshoek|367|390
0|bandlana|463|365
0|bandon|356|381
0|bangweni|428|407
0|bankfontein|381|365
0|bankies|383|392
0|bantini|459|397
0|banzi|403|416
0|baquqini|467|359
0|barensdam|380|382
0|barkly bridge|338|477
0|barkly east|406|368
0|barracuda|431|441
0|bashee|445|416
0|bashee bridge|437|407
0|bathurst|378|472
0|batweni|467|392
0|baviaanskloof farming community|281|477
0|bawa|424|428
0|bay view|422|449
0|bayview|431|438
0|beachfront|380|477
0|beachview|324|493
0|beacon bay|418|451
0|beacon hill|420|441
0|beamont|374|392
0|beans river|338|464
0|beauly|400|396
0|bebeza|408|350
0|bede|378|419
0|bedford|352|439
0|beecham woods|446|425
0|beecham woods|447|425
0|bees vallev|456|352
0|begha mouth|396|467
0|bekileni|427|406
0|beledale|444|382
0|belekana|445|404
0|belekence|448|374
0|belfort|446|336
0|bell|397|462
0|bellavista|353|402
0|bellcrest|368|475
0|bellevue|347|467
0|bellevue|367|392
0|bellrock|441|407
0|belvior|377|408
0|ben avis|376|367
0|ben mbizweni|474|355
0|benard|399|396
0|bende|436|416
0|bengu|396|402
0|bensonvale|397|352
0|berea|362|367
0|bergfontein|357|404
0|bergheim|276|492
0|bergplaas|350|351
0|bernardshoek|284|484
0|bernese|424|446
0|berseba|335|368
0|bertievale|439|343
0|bestersdal|268|461
0|bethania|431|355
0|bethel|428|425
0|bethelsdorp|331|488
0|betshawawini|489|364
0|betshwana|470|360
0|beyele|419|401
0|bhakaleni|465|394
0|bhakaleni|470|384
0|bhala|474|367
0|bhantini|436|367
0|bhantini|460|398
0|bhayi|461|362
0|bhaziya|435|395
0|bhetani|433|405
0|bhibha|455|365
0|bhisho|400|446
0|bhokhwe|424|428
0|bhokweni|476|366
0|bholani|471|396
0|bholothwa|392|410
0|bhoneni|471|367
0|bhongolethu|402|354
0|bhongweni|455|411
0|bhoqo|384|397
0|bhubesi|459|373
0|bhukada|469|384
0|bhunga|447|418
0|bhungeni|473|367
0|bhungweni|479|369
0|bidiza|451|395
0|big umngazi|472|395
0|bikana|444|418
0|bikanadale|444|418
0|bikizana|401|343
0|bilaty|399|409
0|bisi|488|346
0|bittern|441|341
0|bitterplat 1|384|378
0|bityi|440|403
0|bizana|487|364
0|bizana|470|394
0|blaauwater|355|391
0|blaauwskop 1|333|394
0|blaauwskop 2|333|394
0|black fountain|433|347
0|black hill|421|444
0|black rock|460|411
0|black streams|379|396
0|blackwoods|379|409
0|blaufontein|345|372
0|blekana|442|360
0|blenheim|370|394
0|blikana|407|352
0|blikkiesdorp|326|483
0|bloekomhof|432|359
0|bloemendal|354|369
0|bloemhof|358|366
0|bloemof|343|394
0|blomtuin|384|379
0|blouboschpoortjie|351|406
0|bloubospooft|341|387
0|blue bend|419|451
0|blue boulders|378|411
0|blue gum vale|428|384
0|blue hills|378|372
0|blue horizon bay|322|492
0|blue lagoon|444|429
0|bluegum grove|285|461
0|bluegums|393|351
0|bluerock|421|443
0|bluewater bay|335|487
0|bodiam|400|462
0|bodini|417|402
0|bodweni|476|377
0|boesmansriviermond|372|480
0|bogo|423|415
0|bojeni|442|423
0|bojeni|442|424
0|boknes|369|482
0|bokpoort|420|443
0|bokwana|452|381
0|bolo|407|426
0|bolorhweni|481|363
0|bolotwa|430|405
0|bomela|435|415
0|bomvini|451|367
0|bonaparte|372|406
0|bonde|441|423
0|bongolethu|408|410
0|bongolethu|408|411
0|bongweni|426|414
0|bonhill|352|404
0|boniswa|393|390
0|bonny glen|390|392
0|bonnyvale|352|385
0|bontrand|485|346
0|bontrug|330|468
0|bonza bay|419|451
0|boonstepos|340|379
0|booysen park|328|487
0|boplaas|291|486
0|boqo|384|396
0|borderville|346|370
0|bosfontein|359|480
0|bospoort|334|373
0|bosrand|352|362
0|bossenfontein|490|345
0|bossieshoek|364|403
0|bothas ridge|371|462
0|bothaskraal|361|402
0|bothasrus|328|486
0|botterkop|379|391
0|botterleegte|350|367
0|bowden|428|359
0|boxmoor|296|471
0|braamfontein|366|387
0|braamhoek|369|363
0|bracefield|337|459
0|bradgate|382|386
0|braelynn|416|452
0|brakfontein|382|383
0|brandhoek|273|483
0|brandpoort|343|373
0|branstone|377|389
0|braunschweig|398|443
0|braunville|388|394
0|bravo|343|361
0|breakfast vlei|383|455
0|breidbach|400|447
0|briggs haven|399|348
0|broadlands|373|407
0|bromley|374|403
0|brooklyn|342|373
0|broughton|369|381
0|browns vale|368|434
0|bruinklip|263|484
0|brymac|386|409
0|buchele|478|390
0|buffalo|415|453
0|buffalo flats|415|453
0|buffalo harbor|417|453
0|buffalo nek|452|363
0|buffalo thorns|381|395
0|buffelsdoring|382|394
0|buffelsdoring|386|394
0|buhlanyanga|478|379
0|bukazi|473|377
0|bulawa|467|402
0|bulembu|471|373
0|bulembu|394|447
0|bultfontein|332|360
0|bulungulu|456|416
0|bulvlei|332|481
0|bumazi|478|375
0|bumazi|479|374
0|bumbana|400|396
0|bumbana|446|362
0|bumbane|429|393
0|bumbeni|453|369
0|bunga|426|424
0|bunkers hill|417|451
0|buntingville|452|396
0|burgersdorp|360|370
0|burnley|361|392
0|burnshill|386|442
0|burnshill|387|442
0|busila|433|424
0|buto|469|397
0|butsheni|458|363
0|butterworth|426|424
0|buttville|478|367
0|butulo|467|395
0|buwa|441|406
0|buyskloof|351|476
0|buziba|467|378
0|bylletrs|422|445
0|byrnavon|360|353
0|c place|309|495
0|caba|433|398
0|caba|443|373
0|caba|423|411
0|caba vale|442|373
0|cabane|456|370
0|cabane|485|337
0|cabane|487|335
0|cabase|456|363
0|cabazana|471|357
0|cabhane|454|354
0|cacadu|393|399
0|cacadu|393|407
0|cacadu|461|367
0|cafutweni|431|421
0|cafutweni|434|423
0|cala|409|391
0|cala|450|368
0|cala pass|410|389
0|caledonia|371|367
0|calucalu|441|362
0|camama|404|413
0|cambria|297|479
0|cambridge|416|451
0|camerondale|475|394
0|camsha|446|423
0|cancele|450|362
0|cane|479|380
0|cannon rocks|368|483
0|cannonvale|341|481
0|canzibe|459|403
0|cape st francis|307|501
0|caphu|432|418
0|carleen|423|445
0|carnarvon|375|394
0|carrghmore|337|389
0|carrickmoor|362|408
0|castleton|358|390
0|cata|389|433
0|cathcart|390|423
0|cats pass|435|428
0|caweni|437|366
0|cebano|405|351
0|cebe|439|431
0|cebe|441|433
0|cedarville|461|364
0|cefane|428|398
0|cefane|451|410
0|cegcuwana|423|425
0|ceka|443|385
0|celetyuma|390|463
0|centane|432|432
0|centani|431|430
0|centerton|308|486
0|centuli|433|428
0|centuli|443|397
0|centuli|454|362
0|cenyu|401|433
0|cetha|361|404
0|cezu|446|401
0|chachu|392|405
0|chamisso|427|365
0|charnwood|357|384
0|chasant|358|394
0|chatha|389|435
0|cheddar hill|360|359
0|cheviotdale|348|362
0|chevy chase|438|365
0|chevy chase|439|362
0|chintsa|424|445
0|chisirha|390|459
0|chizele|451|403
0|christiana|350|403
0|christmas vale|406|460
0|chumbi|449|396
0|cibeni|466|392
0|cibini|394|390
0|cibini|410|388
0|cibini|419|405
0|cibini|434|399
0|cibini|478|370
0|cicira|436|381
0|cicira|444|396
0|ciko|440|422
0|ciko|441|421
0|cilleria|334|400
0|cingweni|434|411
0|cintsa|423|445
0|cintsa mouth|424|445
0|cintsa mouth west|425|446
0|cirira opleidingskool|446|393
0|cizele|438|413
0|clanville|392|369
0|clarendon marine|326|493
0|clarkebury|431|402
0|clarksdale|380|384
0|clarkson|289|494
0|clarkville|481|361
0|cliffdale|472|367
0|clifford|401|373
0|clifton|351|352
0|clifton|371|394
0|clifton vale|382|404
0|clumber|379|470
0|clydesdale|490|341
0|cobosi|425|402
0|coega|337|485
0|coffee bay|462|410
0|cofimvaba|405|411
0|coghlan|429|397
0|cokomfini|448|372
0|cola|465|369
0|colchester|342|480
0|coldstream|266|491
0|coldstream|375|390
0|coldstream|383|407
0|collingham|357|383
0|collywobbles|441|411
0|colon|434|362
0|colona|458|355
0|coloti|442|357
0|columba|434|431
0|combeni|459|386
0|combleigh|374|410
0|committees drift|378|458
0|commonsvale|487|350
0|content|344|360
0|conway|323|400
0|cookhouse|341|441
0|cooperdale|455|417
0|corbetts hope|361|354
0|cotswold|332|490
0|cotyeni|414|409
0|coville|389|354
0|cradock|335|418
0|cransmoor|428|363
0|crediton|421|439
0|crocodilevlei|457|410
0|crossroads|395|459
0|crossways farm village|319|489
0|croston|353|363
0|croxteth|378|368
0|cuba|402|405
0|cullendale|355|438
0|culunca|447|376
0|cumakala|393|397
0|cumakala|424|412
0|cumngce|464|388
0|cungwana|401|401
0|cungweni|450|416
0|cunstula|445|406
0|cutweni|483|387
0|cuylerville|383|402
0|cwaka|463|375
0|cwebe|454|419
0|cwebe|454|420
0|cwebeni|472|397
0|cwecwe|447|390
0|cwecweni|422|408
0|cwehaland|460|372
0|cwili|433|438
0|cynsen|383|371
0|cyprus dale|420|448
0|cyprusdale|349|370
0|dabane|449|414
0|dadamba|432|421
0|dadamba|434|422
0|dadeni|387|457
0|dadiyane|431|421
0|dagbreek|336|377
0|dagbreek|347|402
0|dagbreek|372|360
0|dalkeith|359|397
0|dallas|426|433
0|dalmanutha|366|366
0|dalmanutha|368|387
0|damanskraal|343|390
0|damarusfontein|336|363
0|dambeni|467|366
0|dambeni|468|365
0|dambeni|470|373
0|dambisa|457|364
0|damdam|392|458
0|damplaas|336|364
0|damplaas|351|360
0|dangers hoek|413|354
0|dangwana|466|394
0|dangwani|477|377
0|daninge|396|464
0|dankeni|444|409
0|darabe|444|406
0|davidsfontein|359|374
0|dawn|368|374
0|daymani|448|363
0|de dam|347|382
0|de heim|355|361
0|de hoek|359|404
0|de hoop|344|399
0|de hoop 2|383|364
0|de hoops|348|353
0|de kloof|333|371
0|de kuien|339|402
0|de leegte|352|401
0|de mistkraal|302|482
0|de mistkraal nedersetting|302|482
0|de rust|343|399
0|de rust 2|359|364
0|de vlakte|262|470
0|de weg|283|461
0|deal party|335|489
0|debe marela|385|447
0|debe nek|390|444
0|debera|423|402
0|debera|423|403
0|deckerts hill|403|410
0|deelspruit|356|354
0|deepdale|489|351
0|delarey|335|485
0|delila|374|375
0|den haag|368|384
0|dengwane|447|341
0|denhaga|377|380
0|dennie park|342|397
0|deochandorris|405|385
0|depus|334|477
0|derrington|361|379
0|despatch|329|485
0|detyana|459|404
0|devon house|335|383
0|dickenstone|377|410
0|die draai|377|359
0|die viel|382|375
0|die vlak|340|387
0|die vlakte|341|388
0|die vlakte|345|398
0|die vlakte|360|399
0|die vlei|356|372
0|die wilge|373|375
0|diepfontein|332|371
0|diepfontein|334|384
0|diepfontein|344|386
0|diepfontein|345|396
0|diepfontein 1|384|369
0|diepfontein 4|349|359
0|dikelo|464|386
0|dikeni|406|403
0|dikeni|452|401
0|dimbaza|392|445
0|diova|441|398
0|diphini|425|441
0|diphini|443|363
0|dipini|437|360
0|diva|426|431
0|dlabheneni|446|361
0|dlakatweni|433|399
0|dlepu|422|430
0|dludlu|443|360
0|dludlu|443|361
0|dobo|375|361
0|dohne|401|433
0|dokodela|458|385
0|dondashe|437|431
0|dondi|469|374
0|dondolo|397|347
0|dongwe|405|449
0|dongweni|397|400
0|donkinvale|334|488
0|donnington|399|440
0|donny brook|421|448
0|doonside|326|469
0|doornbosch|354|404
0|doornfontein|286|456
0|doornhoek|351|386
0|doornkloof|351|402
0|doornkop|340|402
0|doornlaagte|395|399
0|doornylei|331|400
0|dordrecht|386|385
0|doringkloof|349|477
0|doringkraal|364|371
0|doringrivier|347|401
0|dorset|372|476
0|double falls|464|396
0|double mouth|432|441
0|dovedale|487|351
0|dowerville|334|490
0|downley|337|402
0|dragospoortjie|347|390
0|driefontein|341|399
0|driefontein|369|388
0|driefontein|384|374
0|driefontein 1|332|373
0|driehoek|370|378
0|driehoek|373|405
0|driekoppen|358|473
0|driversdrift|386|403
0|droefontein|341|397
0|droefontein|341|398
0|drummond gate|362|411
0|dube location|398|456
0|ducats|417|449
0|dudumeni|477|367
0|dudumeni|478|366
0|duff bank|435|415
0|dukulweni|468|394
0|dukulweni|472|391
0|dulcies nek|401|348
0|dulwane|423|382
0|dulwini|440|410
0|dumasi|477|383
0|dumasini|444|344
0|dumdum|378|397
0|dumisa|483|338
0|duncan village|415|452
0|duneden|363|396
0|dungu|464|379
0|dunvegan|406|382
0|durban mission location|389|460
0|dutyini|467|363
0|dutywa|431|415
0|dwaleni|436|399
0|dwesa|449|422
0|dwesa|450|423
0|dyam dyam|404|460
0|dyamala|376|419
0|dyashi|438|433
0|dyivini|464|373
0|dyobhudaka|390|374
0|dyushu|422|426
0|east bank|344|476
0|east bank|381|476
0|east london|417|452
0|eastlands|486|350
0|ebenda|437|417
0|ebenezer|498|373
0|ebenezer mhlambisos|384|438
0|ebomvini|471|371
0|ebufumbu|454|410
0|echodale|346|403
0|edenfield|331|410
0|edgeton|480|333
0|edrayini|390|462
0|edrom|339|374
0|eenbult 1|342|371
0|eenbult 2|341|371
0|eendrag|377|373
0|eensaam|424|387
0|eensgevonden|356|368
0|eerstegeluk|357|367
0|eersterivierstrand|284|496
0|egoso|421|404
0|eiffel|398|395
0|ekhephini|406|368
0|ekhethekhethe|447|362
0|ekron|344|384
0|el alamen|347|365
0|el alemein|332|382
0|elabafazi|427|392
0|elalini|388|457
0|elands heights|428|362
0|elandsberg|337|406
0|elandskop|353|408
0|elandslaagte|365|370
0|elandsrivier poort|355|403
0|elberveld|349|362
0|eldorado|377|369
0|element|377|362
0|elim|344|393
0|elim|355|360
0|elim|365|393
0|elima soga|401|398
0|elliot|373|367
0|elliotdale|445|409
0|elujecweni|442|380
0|elukolweni|492|347
0|elukoweni|451|355
0|elundi|445|366
0|elundini|334|488
0|eluqolweni|386|458
0|eluqolweni|390|458
0|elutubeni|454|386
0|eluxolweni|412|448
0|emabaleni|386|467
0|emabeleni|435|410
0|emablubini|389|462
0|emandleni|456|396
0|ematshanganeni|413|426
0|embangweni|424|416
0|embugwini|427|416
0|emerald hill|332|493
0|emgcwe|428|417
0|emgcwe|429|416
0|emmanuel|365|360
0|emnexe|406|393
0|emoyeni|457|390
0|empangala|458|390
0|emtabazo|375|418
0|emxaxa|385|457
0|enca|441|380
0|encenjane|494|364
0|endwe|398|401
0|engcobo|420|397
0|engwaqa|480|336
0|engxogi|426|397
0|enon|332|468
0|enqobokeni|374|418
0|ententeni|413|453
0|entsimekweni|392|354
0|envis|482|365
0|enyandeni|452|363
0|enyanisweni|481|333
0|eqokama|431|408
0|equmrha|458|367
0|equtubeni|422|393
0|erasmusdal|370|369
0|erfdeel|344|392
0|erfdeel|349|366
0|erinmore|356|375
0|esehlabeni|453|336
0|esikhobeni|429|428
0|esinquineni|429|411
0|eskweleni|453|403
0|esperanza|372|393
0|etempen|390|461
0|ethembeni|399|443
0|ethembeni|398|443
0|etyeni|446|383
0|eveneser|347|401
0|everton 1|382|405
0|everton 2|383|405
0|ewanrigg|430|438
0|excelsior|339|395
0|excelsior|365|369
0|exeni|435|412
0|expectations|482|343
0|ezelsklip|371|367
0|ezibeleni|383|407
0|fahla|481|384
0|fairfield|355|398
0|fairfield|369|382
0|fairview|281|493
0|fairview|387|382
0|fairview|393|453
0|fairview|404|385
0|fairview|443|424
0|fairview|332|492
0|falakahla|437|414
0|faluku|439|360
0|fama|404|398
0|fama|437|399
0|farmer field m|368|472
0|fathershome|366|367
0|felleng|444|339
0|feltham|428|373
0|feni|391|460
0|ferguson|334|490
0|fernglen|332|491
0|ferreira town|310|494
0|fieldmoor|353|359
0|finne|378|368
0|fish river mouth|389|472
0|flagstaff|474|373
0|fletcherville|435|354
0|floukraal|387|370
0|fokoxo|472|370
0|fontana|424|376
0|fonteinkloof|372|359
0|fonteinplaas|333|391
0|fonteintjie|336|387
0|fordini|429|426
0|forest downs|380|477
0|fort beaufort|371|443
0|fort brown|371|457
0|fort cox|386|442
0|fort donald|476|360
0|fort gale|447|394
0|fort grey|412|453
0|fort harrison|472|393
0|fort hook|406|353
0|fort ivor|418|410
0|fort malan|439|417
0|fort murray|402|449
0|fort warden|421|434
0|fountains estate|309|495
0|fowlds|351|474
0|framesby|331|491
0|frankfort|401|441
0|frankstead|434|370
0|freemantle|391|399
0|fullarton|271|459
0|futye|446|411
0|gabazi|455|375
0|gabeni|462|397
0|gabheni|480|364
0|gaduka|442|389
0|gala|455|366
0|galane|448|357
0|galatyeni|441|366
0|galili|407|388
0|gamtoosriviermond|314|491
0|ganda|376|441
0|gangeni|465|403
0|gangeni|468|378
0|garners drift|413|409
0|garrick|448|424
0|garryowen|402|391
0|gatacre|382|381
0|gatberg|399|348
0|gately|416|453
0|gazini|461|409
0|gciala|443|430
0|gcina|403|346
0|gcwaleni|470|399
0|geduldfontein 2|343|374
0|geelhout|287|496
0|geluk|341|406
0|gelukshof|374|377
0|geluksoord|377|368
0|geluksvlei|368|397
0|gelukwaarts|381|372
0|gelvandale|332|490
0|gelykfontein|338|360
0|gemfane|440|374
0|gemvale|476|392
0|geneva|424|445
0|gengqe|445|408
0|gerluk|357|407
0|gertplaas|399|394
0|gesini|412|405
0|gibralter|389|472
0|gingqi|426|397
0|ginsberg|398|447
0|gladstone|435|340
0|gladswood|356|393
0|glandale|306|453
0|glassridge|395|466
0|gleenmoor|365|378
0|glen adelaide|390|400
0|glen alfa|331|407
0|glen alphen|426|385
0|glen ambrose|362|461
0|glen avice|427|361
0|glen cave|366|384
0|glen cliff|354|445
0|glen eden|424|448
0|glen ewan|362|404
0|glen gregor|353|437
0|glen grey|385|401
0|glen grey hospital|392|399
0|glen holy|460|361
0|glen kobus|377|398
0|glen lynden|348|433
0|glen muir|424|447
0|glen rae|357|390
0|glenconnor|319|468
0|glendinningvale|334|491
0|gleneric|453|355
0|glengariff|424|448
0|glengarry|481|345
0|glengazi|468|395
0|glenhurd|333|491
0|glenlynden|463|367
0|glenmore|380|457
0|glenretha|374|474
0|glenridge|356|356
0|glenrock|356|390
0|glenthorn|357|430
0|glenview|363|475
0|gloria|382|372
0|goboti|422|400
0|godini|446|381
0|godzi|446|382
0|goedehoop|356|393
0|goedehoop|381|362
0|goedemoed|381|364
0|goedgedag|338|393
0|goedvenwag|356|396
0|goedverwacht|333|363
0|goedverwacht|350|374
0|goedverwacht|356|378
0|goedverwacht|366|395
0|goji|443|365
0|gola hashes location|386|453
0|golden valley|341|444
0|golomane|440|365
0|golomi|451|402
0|gompo|415|452
0|gongo|459|382
0|gonubie|421|450
0|gonubie manor|419|449
0|gonubie park|421|450
0|good hope|346|390
0|good hope|365|407
0|good hope|366|376
0|good hope|374|361
0|good hope|445|352
0|goode hoop 2|362|360
0|goodhope|389|454
0|goodi location|395|453
0|goqwana|473|388
0|gosara|438|423
0|goso|420|404
0|goso|465|363
0|gosshill|460|391
0|gotyibe|459|380
0|gotyibene|446|411
0|gotyibeni|436|419
0|gotyibeni|449|410
0|gougednik|355|366
0|goxe|452|361
0|goxe|455|361
0|goxe|477|358
0|gqabati|442|392
0|gqaga|428|392
0|gqaqala|436|381
0|gqebenya|385|403
0|gqeberha|335|491
0|gqiba|445|423
0|gqobonco|430|395
0|gqogqora|440|389
0|gqola|403|459
0|gqoloma|451|365
0|gqora|386|457
0|gqubeni|458|406
0|gqubonco|427|395
0|gqukunqa|442|371
0|gqunce|434|423
0|gqunge|439|429
0|gqunqe|437|429
0|gqunqe|440|430
0|gqunqe|441|430
0|gqutyini|416|395
0|gqwesa|447|365
0|graaff reinet|296|421
0|grahamstown|368|464
0|grassdale|367|386
0|grasslands|360|383
0|grassridge|329|402
0|greenacres|333|491
0|greenfields|415|453
0|greenfontein|345|387
0|greenlands|376|455
0|greenshields park|332|492
0|greystone|350|407
0|griebdale|442|390
0|groenedal|398|397
0|groenfontein|353|396
0|groenfontein|360|400
0|groenkloof|331|402
0|groenvlei|382|385
0|groenvlei 1|363|371
0|groenvlei 2|363|372
0|groot samenkomst|322|418
0|groot strydpoort 1|347|385
0|grootdam|338|399
0|grootdam|356|390
0|grootrivierdrif|301|469
0|grootschuur|363|400
0|grootvlei 1|338|384
0|groxozayo|438|434
0|gruisklip|340|395
0|guba|392|393
0|guba|398|393
0|gubahoek|395|391
0|gubeni|423|441
0|gubenxa kroon|426|384
0|gubhuzi|455|355
0|gubhuzi|455|363
0|gubuzi|462|359
0|gudeka|468|375
0|guduse|440|407
0|gugwini|444|365
0|gugwini|472|358
0|gugwini|490|349
0|gulandoda|422|394
0|gulandoda|424|395
0|gulu|411|457
0|gumdale|368|377
0|gume|450|424
0|gumzana|492|371
0|gungululu|451|387
0|gunguluza|326|485
0|gura|450|371
0|guse|401|404
0|guwini|472|359
0|guxuxu|440|424
0|gwadana|431|420
0|gwadana|432|420
0|gwadu|443|418
0|gwadu|443|420
0|gwili gwili|392|439
0|gxaku|443|357
0|gxaku|444|359
0|gxara|430|411
0|gxara|432|435
0|gxara|434|435
0|gxarha|433|440
0|gxokoza|466|394
0|gxwaleni|475|359
0|ha majoro|437|343
0|ha mothibisi|433|343
0|ha nokholoko|429|354
0|ha qhadi|437|354
0|ha ramarolong|435|338
0|ha sefoko|433|345
0|ha tlhakanelo|436|339
0|haarlem|369|372
0|haasfonteindorings|361|409
0|haaspoort|353|376
0|hackney|372|424
0|hackney and cibini|372|424
0|hadi|450|392
0|hadiaho|441|340
0|haga haga|429|442
0|haisaka|441|339
0|hali no 1|398|396
0|hallack rock|334|492
0|halseton|378|392
0|hamburg|401|464
0|hamsini|459|402
0|hankey|308|486
0|hanover|402|444
0|happy home|423|446
0|happy valley|387|430
0|hardale|437|377
0|hardeveld|397|398
0|hardop|346|400
0|harefield|421|439
0|harmonie|338|384
0|harmonie|341|378
0|harmonie|363|406
0|hart dale|430|385
0|hartbeesnek|354|382
0|hartebeesfontein|354|396
0|hartebeesfontein|370|409
0|hartebeesnek 1|374|409
0|hartebeesnek 2|374|409
0|hasetati|439|347
0|hatchleydene|426|437
0|hazeldene|337|409
0|healdton fingo|372|441
0|healdtown|374|440
0|heathfield|349|404
0|hebehebe|414|420
0|hebron|358|371
0|hebron|364|356
0|hebron|378|393
0|heckel|404|429
0|heights|276|487
0|heilbron|351|398
0|helena|377|380
0|helmekaal|364|360
0|helmekaar|361|405
0|helmekaar|361|407
0|helpmekaar|324|474
0|helpmekaar|381|358
0|hely grove|440|403
0|herberg|342|406
0|herbou|340|407
0|hercules|400|465
0|hermiston|337|474
0|herschel|390|354
0|hessiesdeel|351|357
0|heynsrus|314|480
0|high view|431|387
0|high view|479|360
0|highlands|333|380
0|highlands|360|466
0|highlands|364|392
0|highlands|490|342
0|hilda heath|434|342
0|hillcrest|378|406
0|hillcroft|363|387
0|hillhead|371|364
0|hillside|335|394
0|hillside|347|355
0|hillside|353|380
0|hillside|372|389
0|hillside|376|368
0|hillside|387|401
0|hillside|405|352
0|hillside|473|381
0|hilltop|334|366
0|hilltop|394|395
0|hilltop|476|338
0|hillview|392|387
0|hillvue|349|377
0|hiwahlwazi|480|376
0|hkankweni|446|374
0|hlabati|460|377
0|hlabati|483|377
0|hlabati|483|378
0|hlabatini|482|377
0|hlabatshane|450|400
0|hlabeni|423|417
0|hlabeni|424|418
0|hlakoane|449|340
0|hlane|458|366
0|hlangalane|441|369
0|hlangani|431|424
0|hlani|455|355
0|hlanjwa|395|351
0|hlankomo|470|366
0|hlapabomvu|469|381
0|hlobo|427|413
0|hlobo|425|414
0|hlomendlini|394|353
0|hluleka|467|404
0|hlwahlwazi|478|376
0|hobeni|452|418
0|hoekskraal|322|456
0|hofisi|449|364
0|hofmeyr|341|397
0|hogsback|382|435
0|hohane|453|368
0|hohobeng|403|347
0|hole in the wall|460|412
0|holela|432|424
0|holland park|334|490
0|holy cross mission|480|376
0|home park|381|408
0|honeyville|245|458
0|hoogland|358|362
0|hoogstede|356|360
0|hoogstede 1|353|405
0|hoogstede 2|354|407
0|hope vale|368|386
0|hopefield|368|395
0|hopeleigh|348|405
0|hopevale|487|350
0|hopewell|330|461
0|hopewell|374|410
0|hopewell|379|366
0|hopewell|386|464
0|hopewell|423|443
0|hopwood|367|394
0|horseshoe|389|440
0|horton|385|456
0|hota mbeule|410|398
0|hototo|453|355
0|hottentotspoort|294|473
0|houtkloof|309|478
0|howiesons poort|366|466
0|hughenden|376|394
0|huguenot|370|374
0|hukuwa|372|417
0|hukwini|444|370
0|humansdorp|304|494
0|humewood|335|492
0|hunters retreat|328|491
0|ida|368|386
0|ida|404|386
0|idutywa river|435|413
0|igoda mouth|412|455
0|ilinge|386|410
0|ilitha|403|447
0|imvani|387|412
0|indawana|472|328
0|indwana|402|395
0|indwe|396|389
0|inhoek|342|378
0|innistore|407|385
0|inxu drift|443|379
0|irisdale|428|442
0|ironstone|449|401
0|isidenge bosboustasie|395|438
0|isilindini|462|373
0|isinuka|474|394
0|isityam|425|421
0|ivanhoe|373|389
0|izeleni|398|441
0|jabula|443|400
0|jaftas|394|442
0|jakkals pos|349|384
0|jakkalsbank|383|381
0|jakkalspoort|343|400
0|jalamba|447|412
0|james calata|377|375
0|jansenville|301|450
0|jarman tsp|332|490
0|jeffreys bay|310|495
0|jeffreys bay lifestyle estate|309|494
0|jengce|441|382
0|jericho|334|391
0|joewyns park|368|395
0|jojweni|400|460
0|jojweni|415|398
0|jojweni|421|426
0|jojweni|422|428
0|jojweni|428|429
0|jojweni|429|432
0|jojweni|445|399
0|jojweni|451|404
0|jojweni|457|407
0|jokwenus location|387|467
0|josefsdeel|356|353
0|joubertina|271|486
0|joubertina|373|364
0|jozannas nek|397|354
0|jozannashoek|398|354
0|jubilee park|326|483
0|jujura|444|426
0|junction ferry|445|377
0|kaalplaas|342|394
0|kabega|330|491
0|kabeljous|310|494
0|kaffelskraal|354|365
0|kafferskraal|336|381
0|kafferskraal|343|376
0|kaffersleegte 1|343|403
0|kaffersleegte 2|342|403
0|kaffersleg|437|364
0|kalalo|445|410
0|kalana location|394|454
0|kalkfontein|375|407
0|kamas|383|449
0|kamas location|389|452
0|kamastone|372|414
0|kamastone|371|413
0|kambi|444|390
0|kamesh|326|482
0|kamp|373|359
0|kampplek|453|420
0|kanossa|354|352
0|kanya|486|377
0|kanyayo|485|373
0|kanyayo|486|374
0|kanye|422|396
0|kappiesfontein|359|372
0|karberg|373|431
0|kareebosleegte|344|395
0|kareedouw|287|491
0|kareedouw|343|361
0|kareehoek|337|394
0|kareekloof|338|405
0|kareekloot|338|394
0|kariega|327|483
0|kasa|444|414
0|kasouga|375|478
0|kasouga road|375|478
0|katinyanga|422|398
0|katkop|440|364
0|kaulela location|390|458
0|kaysers beach road|406|460
0|kefani|425|444
0|kei and bulhoek|369|413
0|kei bridge|420|432
0|kei mouth|434|439
0|kei road|404|440
0|keilands|402|418
0|keiskammahoek|390|439
0|kelswood|421|441
0|kendrew|294|432
0|kenilworth|346|407
0|kenmore|425|377
0|kensington|355|380
0|kensington|334|490
0|kenton|372|479
0|kenton on sea|373|480
0|kepisini|457|331
0|kerrera|406|384
0|keti|423|412
0|kettershoek 1|373|398
0|keurbos|254|468
0|keylock|394|410
0|khalankomo|446|367
0|khaya mnandi|329|486
0|khiba|390|351
0|khiwane|401|459
0|khohlombeni|456|393
0|khohlong|451|341
0|kholweni|459|331
0|khowa|415|383
0|khwabo|408|351
0|khwenxurha|421|440
0|khwetshe|433|426
0|kidds beach|410|458
0|kildare|375|366
0|kildare|423|443
0|killarney|430|369
0|killarney|431|343
0|killarney|458|375
0|kilroe beach|490|384
0|king neptune|337|485
0|kings glen|362|391
0|kings heights|371|470
0|kings lynn|393|457
0|kings ride|473|394
0|kingscofe|399|462
0|kingslynn|334|383
0|kini bay|326|494
0|kinira|456|360
0|kinira drift|443|348
0|kinira poort|439|350
0|kinirapoort|440|348
0|kirbys post|453|370
0|kirkwood|328|468
0|kiwane|404|462
0|klein camp|359|479
0|klein kareepoort|346|356
0|klein mayburgsdam|341|391
0|klein strydpoort|347|388
0|klein withoek|337|365
0|kleinbos|270|492
0|kleinemonde|381|473
0|kleinemonde|386|474
0|kleingeluk|366|380
0|kleinmonde|386|474
0|kleinpoort|308|465
0|kleinskool|331|487
0|kleinvie|340|366
0|kleinvlei|361|357
0|kliodrift|346|393
0|klipbaken|380|377
0|klipdam|355|402
0|klipfontein|279|475
0|klipfontein|330|458
0|klipfontein|339|380
0|klipfontein|353|391
0|klipfontein|377|394
0|klipgat|282|456
0|klipheuwel|309|492
0|klipkraal|348|409
0|klipkraal|374|386
0|klipkraal 2|349|409
0|klipkuil|349|365
0|klipplaat|289|453
0|klipplaat|387|456
0|klipplaat 1|370|383
0|klipspruit|481|349
0|klondyke|475|379
0|knapdale|405|382
0|knapps hope|383|446
0|knoetze|269|461
0|knole park|361|356
0|knowsley|360|416
0|kobonqaba|435|430
0|kobonqaba|438|434
0|kobonqaba|438|436
0|koentekraal|277|455
0|kohla|470|393
0|kohlo|454|411
0|kohlo|458|409
0|kohlogolo|471|393
0|koloni|464|378
0|kom nader|410|455
0|komanas|384|393
0|komga|416|434
0|komhlulu|399|454
0|komkhulu|427|419
0|komkhulu|429|427
0|komkhulu|443|396
0|komkhulu|458|335
0|komkulu|388|463
0|komkulu|391|460
0|komkulu|409|395
0|komkulu|415|400
0|komkulu|428|392
0|komkulu|432|363
0|komkulu|439|423
0|komkulu|440|375
0|komkulu|441|422
0|komkulu|442|422
0|komkulu|451|397
0|kommandantskop|367|372
0|kommandokraal|316|457
0|komweer|339|359
0|kongeni|437|398
0|kongeni|437|399
0|kopfontein|357|369
0|koppiesfontein|345|368
0|korenhof|367|360
0|korenthi|483|333
0|korhaansdrif|325|475
0|korsten|333|490
0|kotana|426|417
0|kote|467|402
0|kotishini|441|402
0|kotyana|456|413
0|kougadam|298|482
0|kraaifontein|380|378
0|kraaiplaas|334|390
0|kraal|400|452
0|kraalfontein 2|370|374
0|krakeelrivier|267|485
0|kransplaat|357|385
0|kransvoelleegte|337|400
0|krauses beach|424|447
0|kromhoek|492|343
0|kromriver|344|466
0|kromriviermond|307|499
0|kromspruit|400|351
0|kroonberg|359|392
0|kroonhoek|454|340
0|kroonvale|297|421
0|kroonviel|354|352
0|kruisfontein|303|493
0|kruithoring|323|474
0|ku buka|442|409
0|ku bungu|461|388
0|ku canti|443|404
0|ku duka|436|394
0|ku dupu|471|377
0|ku dyobhudaka|391|393
0|ku fefa|441|379
0|ku gcobane|475|389
0|ku gengqe|445|405
0|ku gilandoda|429|407
0|ku goeyana|442|380
0|ku gwexintaba|479|388
0|ku hlaba|427|392
0|ku hlope|445|405
0|ku kombe|457|403
0|ku liweni|396|400
0|ku lozulu|448|405
0|ku ludondolo|438|408
0|ku madukuda|455|373
0|ku magubu|441|403
0|ku malongwe|450|403
0|ku mankazana|446|408
0|ku mankenkeza|495|371
0|ku manzimdaka|425|388
0|ku mapahla|443|408
0|ku maqebevu|465|398
0|ku masadala|479|385
0|ku mate|475|370
0|ku mayima|434|385
0|ku mhlabubomvu|445|407
0|ku msikiti|442|410
0|ku mtwebula|463|403
0|ku mvezo|438|409
0|ku ncengana|438|404
0|ku ndaca|428|397
0|ku ndile|468|376
0|ku ndlazi|471|379
0|ku ndlunkulu|448|401
0|ku ndlunkulu|453|401
0|ku ndoda|434|381
0|ku ngcengane|434|383
0|ku nikwe|478|385
0|ku njombela|434|399
0|ku nkongolo|474|378
0|ku nokana|447|403
0|ku nomadambe|410|395
0|ku nomadolo|444|381
0|ku nomcamba|463|399
0|ku nongcwengana|444|389
0|ku nonyentu|423|396
0|ku nqwati|433|399
0|ku ntabo sigogo|444|370
0|ku ntlotshe|444|370
0|ku nyokinala|437|396
0|ku nyongwane|462|376
0|ku qudu|443|382
0|ku qwebeqwebe|419|406
0|ku qwempe|387|394
0|ku raxa|447|401
0|ku rebu|469|401
0|ku sigiba|446|402
0|ku sinxuzula|446|406
0|ku tikitiki|446|387
0|ku tsolokazi|390|392
0|ku xawuka|430|405
0|ku zikonkwane|411|387
0|ku zitungu|369|415
0|kuamanzimnyama|457|416
0|kubangqo|445|423
0|kubeka|450|406
0|kubeke|432|396
0|kubeyele|418|401
0|kubhobhodla|473|358
0|kubhukazi|451|368
0|kubilatye|397|408
0|kubojane|419|398
0|kubom|441|416
0|kuboniswa|393|390
0|kubusie woolwash|401|435
0|kucabazana|473|356
0|kucane|458|364
0|kucitwayo|483|374
0|kucwalinkungu|458|365
0|kudidi|431|399
0|kudlabhane|447|368
0|kudlakavu|393|410
0|kudubeni|385|400
0|kududumashe|397|407
0|kufani|382|398
0|kufundakubi|443|416
0|kugambushe|454|411
0|kugilanqodo|420|393
0|kugodola|453|360
0|kugqangushe|459|412
0|kugqaza|475|362
0|kugroxo|443|423
0|kugudlintaba|462|360
0|kugunjana|436|403
0|kugwabeni|479|366
0|kugxara|431|411
0|kuhota|409|396
0|kujaho|390|391
0|kujonga|462|409
0|kukavara|388|400
0|kukose|417|409
0|kulambeni|464|395
0|kulanganci|405|397
0|kulo ngqa|414|401
0|kulofumbata|445|426
0|kulogongoto|441|426
0|kulogqogqa|442|426
0|kulohopana|440|426
0|kulojingqi|445|428
0|kulombete|443|412
0|kulombombo|448|416
0|kuloqolo|397|410
0|kulotshazi|440|427
0|kulovulandi|443|424
0|kuludondolo|438|408
0|kuludwele|453|366
0|kulufini|405|406
0|kulutsheko|464|365
0|kuluxomo|435|400
0|kumabangula|405|401
0|kumabhikiji|466|369
0|kumabula|491|368
0|kumacibini|465|355
0|kumagwala|405|409
0|kumahamane|456|369
0|kumahasana|444|419
0|kumahasana|446|424
0|kumahlungulu|405|404
0|kumahlungulu|409|400
0|kumajaba|440|381
0|kumanyisani|430|397
0|kumanzamnyama|463|364
0|kumanzana|408|392
0|kumapiko|390|461
0|kumaqanda|427|400
0|kumaqashu|396|397
0|kumaqashu|396|400
0|kumate|476|368
0|kumathumbu|442|360
0|kumaya|398|410
0|kumayibe|438|392
0|kumbaxa|410|402
0|kumbonda|440|413
0|kumbozwana|438|397
0|kumbulunga|437|365
0|kumembesi|442|422
0|kumgawuli|437|394
0|kumgedezi|464|364
0|kumkulu|449|422
0|kumlandena|469|363
0|kumnxekazi|460|368
0|kumpurwana|451|363
0|kumtala|418|396
0|kumtukuma|430|398
0|kumtyamde|408|407
0|kuncalolo|437|399
0|kuncityana|449|413
0|kuncwana|411|407
0|kundayingana|485|360
0|kundindini|452|357
0|kundonga|400|398
0|kundulu|388|406
0|kungcaca|410|404
0|kungcoti|441|370
0|kungcuka|394|400
0|kungqane|472|366
0|kungqovu|435|394
0|kungqungqumbe|451|417
0|kungqutu|438|414
0|kungqwaru|414|404
0|kunjemane|434|405
0|kunkazana|443|427
0|kunkolonga|394|405
0|kunkumba|458|413
0|kunkundla|482|367
0|kunkunzimbini|457|402
0|kunomadamba|412|399
0|kunomadolo|466|390
0|kunomcamba|464|401
0|kunomxhathalala|459|369
0|kunonyongothi|464|369
0|kunoxhungutshe|463|367
0|kunozolisa|464|367
0|kunqumakala|413|399
0|kunqwati|433|398
0|kuntabankulu|440|347
0|kuntlamvukazi|478|360
0|kuntlonze|399|408
0|kuntsimba|428|405
0|kunyongwane|402|408
0|kupapana|455|365
0|kupapane|457|369
0|kupapane|458|369
0|kuphahla|416|397
0|kuqengqeleka|426|408
0|kuqoba|416|401
0|kuquilikawa|449|362
0|kuqwempe|404|392
0|kusauti|404|395
0|kusikulume|448|412
0|kusipusipu|468|389
0|kusitana|451|359
0|kusiwisa halt|481|364
0|kusosiba|457|368
0|kusunduza|445|417
0|kususa|458|369
0|kutela|473|359
0|kutsembeyi|385|395
0|kutshatshu|415|398
0|kutshulu|457|361
0|kutyawana|405|409
0|kuvulindawo|445|418
0|kuwelakabini|464|355
0|kuwohlo|406|407
0|kuxama|447|414
0|kuxenge|433|395
0|kuxolo|453|366
0|kuzele|464|391
0|kuzingqutu|379|401
0|kwa altile|401|457
0|kwa bala|481|378
0|kwa beja|458|374
0|kwa bhumbuta|482|382
0|kwa cita|485|377
0|kwa coka|479|378
0|kwa dabula|425|410
0|kwa dick|476|383
0|kwa dukatole|442|406
0|kwa dumba|458|378
0|kwa dunjane|449|373
0|kwa gambushe|472|387
0|kwa gangata|475|388
0|kwa gcaleka|445|390
0|kwa gcina|424|398
0|kwa gininda|462|386
0|kwa gomatana|451|407
0|kwa gora|467|396
0|kwa gqwaru|474|381
0|kwa gulwa|461|398
0|kwa guqaza|458|399
0|kwa herman|439|397
0|kwa hoyi|395|461
0|kwa hoza|381|459
0|kwa kahla|438|393
0|kwa kumba|463|371
0|kwa lubilo|389|465
0|kwa lutiko|385|466
0|kwa madiba|458|378
0|kwa magcude|468|380
0|kwa magqadazeni|461|375
0|kwa mampengeni|459|380
0|kwa maqosha|387|458
0|kwa maradede|449|402
0|kwa mbanyaru|457|408
0|kwa mbokotwebomvu|480|386
0|kwa mkontwana|385|467
0|kwa mlawu|454|404
0|kwa mnqanqeni|404|401
0|kwa mtyatyamba|417|402
0|kwa ndaba|396|462
0|kwa ndata|465|405
0|kwa ndinja|454|406
0|kwa ndlankomo|383|440
0|kwa ndovelana|478|388
0|kwa ngcamama|401|460
0|kwa ngcanasa|448|371
0|kwa ngxabane|449|372
0|kwa ninwayo|453|406
0|kwa njeya|472|371
0|kwa nolokoza|460|384
0|kwa nomadola|382|438
0|kwa nomsenge|473|392
0|kwa notaza|458|371
0|kwa nozizityana|447|373
0|kwa ntabezulu|440|409
0|kwa ntambula|472|378
0|kwa ntiskwe|449|375
0|kwa ntshoma|455|405
0|kwa ntshoma|456|405
0|kwa nyabeni|460|375
0|kwa nyembezi|443|388
0|kwa nyokana|457|373
0|kwa nzolo|428|394
0|kwa pahla|436|398
0|kwa pahla|450|405
0|kwa pikoli|383|460
0|kwa qala|437|383
0|kwa qeda|485|374
0|kwa qoboshendlini|471|391
0|kwa tshezi|451|408
0|kwa tshezi|456|411
0|kwa xego|439|395
0|kwa xoxo|424|400
0|kwa zulu|454|403
0|kwa zulu|460|401
0|kwa zulu|471|388
0|kwa zwelinzima|428|396
0|kwaaiman|456|407
0|kwaairivier|332|409
0|kwabanqo|446|414
0|kwabawu|457|415
0|kwabhala|474|366
0|kwabhushula|474|381
0|kwabiba|475|364
0|kwabinca|412|396
0|kwabipa|481|365
0|kwabitsha|447|425
0|kwaboto|459|413
0|kwacawu|456|407
0|kwacetshe|473|364
0|kwacingane|434|433
0|kwacoka|484|376
0|kwadebese|437|435
0|kwadesi|452|417
0|kwadilatashe|433|399
0|kwadlambula|486|379
0|kwadlomo|415|403
0|kwadlomo|416|399
0|kwadlomo|418|402
0|kwadudumashe|396|407
0|kwadulathi|476|336
0|kwadungu|455|367
0|kwafane|431|395
0|kwafeni|429|435
0|kwagambu|407|406
0|kwagcina|395|406
0|kwagcina|404|391
0|kwagcwabe|440|365
0|kwaggasvalkte|340|396
0|kwaginiswayo|480|369
0|kwagomatana|450|407
0|kwagubevu|434|397
0|kwaguga|461|366
0|kwagwalani|387|465
0|kwagxubana|419|401
0|kwahadi|442|427
0|kwahadi|442|428
0|kwahala|406|400
0|kwahlati|487|375
0|kwahlombe|462|356
0|kwahlomendlwini|447|342
0|kwahome|483|378
0|kwajaji|389|467
0|kwajozana|445|364
0|kwakanya|460|356
0|kwakati|482|366
0|kwakesa|449|354
0|kwakesa|453|356
0|kwakotilitye|370|416
0|kwakwebulana|409|411
0|kwalanga|445|364
0|kwalibalele|385|459
0|kwaluvundu|441|423
0|kwam|458|381
0|kwamacibe|435|431
0|kwamagadla|445|343
0|kwamagcakini|483|340
0|kwamagxaki|332|487
0|kwamahlazeka|444|361
0|kwamahomba|422|440
0|kwamajija|431|396
0|kwamanci|474|367
0|kwamanzikraka|374|416
0|kwamasingatha|397|446
0|kwamaxaka|457|392
0|kwamaya|431|398
0|kwamaya|462|397
0|kwamayijl|448|423
0|kwamazamisa|446|420
0|kwambekeni|421|402
0|kwambhali|383|396
0|kwambiba|477|365
0|kwambobo|444|338
0|kwambombela|414|408
0|kwambongendlu|422|432
0|kwamcatuve|407|405
0|kwamdange|429|432
0|kwamdingi|396|445
0|kwamganu|453|415
0|kwamgcodo|404|390
0|kwamhaga|432|400
0|kwamhaga|435|399
0|kwamhlaza|469|384
0|kwamhlekwa|389|464
0|kwamiya|444|395
0|kwamjanyane|465|402
0|kwamjo|434|435
0|kwamkololwana|490|362
0|kwamlawu|460|407
0|kwamleko|440|349
0|kwamnyamana|448|355
0|kwampeko|388|467
0|kwampisi|488|373
0|kwampotulo|410|412
0|kwampundu|411|447
0|kwamtebele|425|418
0|kwamtintsilana|422|427
0|kwamtonjana|396|396
0|kwamvemve|391|460
0|kwamyataza|448|418
0|kwanaqutywa|465|401
0|kwancani|377|397
0|kwancaza|374|430
0|kwancwane|386|457
0|kwandarana|463|355
0|kwandavini|472|364
0|kwandesane|431|433
0|kwandibaniso|418|408
0|kwandima|431|396
0|kwanditya|455|414
0|kwanduku|441|428
0|kwangali|412|407
0|kwangcanase|446|365
0|kwangezana|447|414
0|kwangquwa|385|457
0|kwangudle|411|407
0|kwangutyana|482|367
0|kwangutyana|482|369
0|kwangutyana|485|369
0|kwangxuthu|402|409
0|kwanikwe|488|365
0|kwanjana|438|424
0|kwankau|440|339
0|kwanobhokwe|415|407
0|kwanobuhle|327|485
0|kwanokatana|439|417
0|kwanokepeyi|410|394
0|kwanongxeke|437|416
0|kwanontsinga|434|436
0|kwanqana|444|360
0|kwantandayo|468|387
0|kwantloko|447|423
0|kwanyana|465|398
0|kwanyana|466|397
0|kwanyathi|463|367
0|kwanzolo|427|396
0|kwapalani|452|356
0|kwapewuta|446|414
0|kwapita|383|447
0|kwaposi|405|460
0|kwaqala|438|383
0|kwaqiya|436|398
0|kwaqoba|419|399
0|kwaqukuswayo|469|392
0|kwaqungebe|480|361
0|kwarasi|453|419
0|kwarela|470|395
0|kwasaba|438|398
0|kwasandile|404|458
0|kwashwini|403|407
0|kwasibonda|457|336
0|kwasidumo|457|406
0|kwasilatsha|423|441
0|kwasogula|441|413
0|kwasongwevu|450|421
0|kwatanda|386|396
0|kwatinidubu|372|443
0|kwatshatshu|396|405
0|kwatsita|462|366
0|kwatuba|390|465
0|kwatwalo|370|415
0|kwavelelo|446|411
0|kwavikinduku|456|336
0|kwawezo|408|420
0|kwaxokoshe|437|395
0|kwaxusha|381|399
0|kwayimani|429|417
0|kwayoba|457|367
0|kwazakhele|333|488
0|kwazengele|451|356
0|kwazibunu|435|432
0|kwazulu|465|368
0|kwazulu|465|369
0|kwazulu|466|367
0|kwazulu|473|382
0|kwelera|423|448
0|kwelera|419|444
0|kwelerha|419|445
0|kwelesha|423|403
0|kwenxura|424|440
0|kwenxura|448|398
0|kwezana|410|410
0|kwezana|376|444
0|kwezinaledi|406|368
0|kwilini|444|421
0|la mascotte|384|359
0|la motte|355|386
0|lady frere|393|399
0|lady grey|392|358
0|lahlangubo|408|387
0|lahlangubo|440|361
0|lahlangubo|374|419
0|lalini|381|400
0|lalini|395|462
0|lalini|397|407
0|lalini|409|397
0|lalini|425|413
0|lalini|431|407
0|lalini|432|405
0|lalini|435|384
0|lalini|435|396
0|lalini|435|402
0|lalini|435|426
0|lalini|439|411
0|lalini|442|415
0|lalini|443|415
0|lalini|446|384
0|lalini|446|427
0|lalini|449|421
0|lalini|453|420
0|lana|372|377
0|lands end|443|393
0|lands end|450|410
0|langanci|406|398
0|langdon|426|396
0|langeni|473|384
0|langfontein|373|372
0|langkloof|345|395
0|langpoort|399|395
0|langverwacht|367|357
0|langverwag|369|373
0|lanti|399|406
0|lapesini|384|397
0|lapesini|390|399
0|larochelle|364|409
0|laughing waters|257|465
0|lavinia|382|396
0|lawudini|411|401
0|le bron|359|367
0|leach bay|416|455
0|leeukop|356|359
0|leeukuil|331|400
0|leeuwfontein|382|382
0|leeuwkop|377|381
0|leeuwkuil 1|359|388
0|leevdrift|359|446
0|lehlakaneng|441|349
0|lehlohonola|452|338
0|lehmansdrif|372|407
0|lekgwareng|436|360
0|lekhalaneng|442|346
0|lekhalong|437|344
0|lekhoba|439|351
0|lemaenfontein|378|386
0|lemoen kloof|335|381
0|lemoendontein|381|358
0|lemoenfontein|422|442
0|lemoenkloof|384|389
0|lemoenkloof 2|374|371
0|lentelus|382|360
0|lenye|387|442
0|lesfontein|337|393
0|lesseyton|376|405
0|lewuswood|387|462
0|libode|457|392
0|liebendal|346|399
0|liepsfontein|336|370
0|likamoreng|436|340
0|likhetlane|439|343
0|lily vale|383|410
0|lily vale|427|439
0|lilyvale|384|453
0|lindesdal|334|403
0|lindini|446|394
0|lindsay|426|420
0|lingelihle|335|418
0|lingeni|479|384
0|linotsing|442|351
0|lismore|369|395
0|liviersrust|372|374
0|lixeni|427|387
0|lixeni|428|391
0|lixeni|431|432
0|lixeni|440|369
0|locke moore|375|476
0|loerie|314|488
0|loerieheuwel|313|488
0|lokasie|347|470
0|lokasie|397|389
0|lokishini|408|399
0|lokishini|433|365
0|lokishini|438|364
0|lombards post|374|474
0|lombardy|360|399
0|lonci|455|362
0|lone tree|423|444
0|lonely|336|400
0|longden|432|383
0|longlands|398|396
0|longlee|350|471
0|longmore|317|487
0|longsought|391|352
0|lookout|424|405
0|lorraine|331|492
0|loskop|366|390
0|loskop|379|364
0|lotana|454|381
0|lotha|433|405
0|lottering|267|492
0|louden|437|370
0|louis botha|353|366
0|lourdes|481|337
0|louterwater|265|485
0|louwsrust|373|370
0|love dale|356|397
0|lovedale|378|443
0|lovemore heights|332|493
0|lovemore park|332|494
0|lower cala|407|391
0|lower didimana|369|415
0|lower flucwecwe|416|398
0|lower gqobonco|430|395
0|lower gretna|371|391
0|lower mcambalala|402|405
0|lower mdumbi|456|401
0|lower mkate|471|385
0|lower mnyolo|431|394
0|lower mtingwevu|406|400
0|lower mvenyane|460|357
0|lower ngqwara|448|403
0|lower qora|431|424
0|lower rabula|390|442
0|lower rainy|462|402
0|lower sabelele|400|416
0|lower tsitsana|433|365
0|lower tyira|450|377
0|lower wolf river|388|440
0|lowlands|331|407
0|lubacweni|457|366
0|lubaleko|456|336
0|lubaleko|469|357
0|lubalekweni|447|405
0|lubanzi|459|388
0|lubisi|420|394
0|lubisini|437|351
0|lubomnini|441|419
0|lubomvini|441|419
0|lucerna|288|491
0|lucernedale|334|389
0|lucwecwe|416|400
0|ludaka|447|409
0|ludakeni|407|388
0|ludalasi|467|396
0|ludeke|482|362
0|ludeke|483|363
0|luderitzbucht|351|374
0|ludiza|443|417
0|ludlameni|458|373
0|ludonga|467|386
0|luembo|417|399
0|lufafa|457|365
0|lufefeni|460|334
0|lufutha|408|397
0|lugada|444|345
0|lugalakaxa|459|367
0|lugaqweni|472|393
0|lugcadweni|436|353
0|lugolweni|458|365
0|lugolwenie|425|395
0|lugongqoso|466|401
0|lugongqozo|465|378
0|luhewini|424|398
0|luhlalwini|405|394
0|lujecweni|441|381
0|lujecweni|477|372
0|lujiza|401|463
0|lujizweni|454|401
0|lujizweni|457|401
0|lukahlambeni|479|374
0|lukanyisweni|484|371
0|lukolweni|440|418
0|lukuni|464|387
0|lukwetu|441|400
0|lukwetu|442|397
0|lulwalweni|449|401
0|luna|492|364
0|lunda gate|445|342
0|lundie|443|420
0|lundini|455|364
0|lundini|486|378
0|lundins nek|411|356
0|lundzwana|475|364
0|lunyingweni|462|369
0|lupatana|487|387
0|lupilisweni|479|364
0|lupindo|444|349
0|lupindweni|383|395
0|lupondweni|441|409
0|luqaqeni|458|336
0|luqolweni|370|417
0|luqolweni|404|400
0|luqolweni|447|367
0|luqoqweni|475|388
0|lusasa|423|439
0|lushington|410|458
0|lushof|359|377
0|lusikisiki|477|385
0|lusizi|438|430
0|lusizini|425|441
0|lusizini|455|372
0|lusizini|464|397
0|lusthof|355|355
0|lusthof|379|357
0|lusuthu|464|361
0|lutambeko|464|377
0|lutambeko|476|363
0|lutanibebo|464|377
0|lutateni|458|359
0|lutengela|470|391
0|lutengele|471|390
0|lutha|406|387
0|lutoli|450|391
0|lutshatsheni|463|385
0|lutsheni|464|407
0|lutsheni|473|381
0|lutshikini|460|360
0|lutshini|446|379
0|lututu|443|414
0|lutwayizo|451|420
0|luvundu|441|422
0|luwandlane|452|371
0|luxeni|380|400
0|luxeni|406|389
0|luxeni|434|398
0|luxeni|445|346
0|luxhomo|427|419
0|luxwesa|464|363
0|luyengweni|448|355
0|luzi|437|360
0|luzupu|472|384
0|lwandile|464|405
0|lwandile|465|406
0|lwandlana|432|396
0|lwandlana|463|385
0|lwandlana|471|377
0|lyndhurst|367|359
0|lyngdal|398|395
0|ma africa|447|422
0|mabandlas|381|440
0|mabandlas location|381|441
0|mabbalane|433|363
0|mabehana|459|407
0|mabele|411|353
0|mabetshe|458|399
0|mabheleni|434|407
0|mabheleni|434|412
0|mabheleni|443|361
0|mabhetsha|458|399
0|mabofolweni|386|462
0|mabofu|473|366
0|mabofu|477|367
0|mabomvu|474|356
0|mabongo location|396|454
0|mabongweni|451|361
0|mabugulu|434|365
0|mabula|442|337
0|macacuma|397|348
0|macangceni|411|388
0|maceneni|459|356
0|macheleni|458|360
0|macheleni|458|362
0|machibini|446|372
0|macibini|386|407
0|macireni|440|412
0|macivini|446|359
0|macleantown|411|443
0|maclear|433|373
0|macubeni|392|393
0|madada|481|373
0|madadana|493|367
0|madakeni|462|408
0|madela|423|401
0|madladleni|418|398
0|madlangeni|441|355
0|madlotsheni|415|411
0|madokodeni|450|371
0|madotyeni|472|376
0|maduna|446|350
0|madwakazana|470|372
0|madwaleni|437|360
0|madwaleni|447|384
0|madwaleni|449|401
0|madwaleni|452|415
0|maerman|411|394
0|mafini|459|393
0|mafukeni|457|388
0|mafusini|433|364
0|mafusini|473|392
0|magadla|396|354
0|magaleni|372|442
0|magashu|396|400
0|magazana|448|416
0|magcakin|454|391
0|magda|337|388
0|magdala|355|396
0|magdalena|362|355
0|magezimeni|442|381
0|maghatseng|440|351
0|maghatseng|443|352
0|magjuan|341|407
0|magombeni|480|365
0|magontsini|438|395
0|magontsini|444|379
0|magqabasini|475|367
0|magqabi|434|418
0|magqagqeni|457|368
0|magqagqeni|464|367
0|magqazeni|390|460
0|magqubeni|440|380
0|magunyeni|443|357
0|magusheni|478|364
0|magutyubeni|435|365
0|magutywa|444|379
0|magwaca|440|366
0|magwateni|401|391
0|magwigi|397|355
0|magxeni|448|366
0|magxeni|454|366
0|magxeni|456|367
0|magxeni|458|351
0|mahaneng|435|348
0|mahasana|446|424
0|mahemeng|437|355
0|mahlaba|483|370
0|mahlake|443|355
0|mahlatini|407|409
0|mahlatini|453|390
0|mahlenhlanzi|429|424
0|mahliwane|431|420
0|mahlubini|406|412
0|mahlubini|414|396
0|mahlubini|421|413
0|mahlubini|442|379
0|mahlungulu|408|398
0|mahlungulu|450|373
0|mahlungulu|450|409
0|mahobe|441|356
0|main|418|407
0|maipase|392|446
0|maitland|393|470
0|majamanini|391|452
0|majavu|482|363
0|majodini|450|375
0|majolantaba|468|390
0|majuba|398|444
0|majuba nek|403|352
0|majulumani|467|364
0|makaka|440|416
0|makasi|386|402
0|makelekete|464|373
0|makeng|438|360
0|makeswa|468|401
0|makhaba|413|354
0|makhalitseng|441|350
0|makhegwini|459|366
0|makhetheng|472|366
0|makholweni|460|332
0|makhumsha|409|351
0|makomereng|442|336
0|makuleni|445|366
0|makwababa|417|406
0|makwanteni|492|374
0|makwatlane|433|354
0|malabar|331|490
0|maladini|442|367
0|malepelepe|448|378
0|maletswai|374|357
0|malfontein|336|398
0|malindini|437|403
0|maliwa|476|376
0|malmaison|327|468
0|malo|399|397
0|malongwana|478|371
0|malongwe|454|362
0|malpas|421|360
0|malulwane|446|420
0|maluti|449|339
0|mama|389|447
0|mamata|393|446
0|mambebevini|472|362
0|mamfeneni|388|393
0|mamfeneni|403|409
0|mamfengwini|413|403
0|mamfengwini|414|400
0|mamfengwini|430|396
0|mamfenweni|465|405
0|mampingeni|438|394
0|mampingeni|447|402
0|mampola|458|331
0|mampondomisini|460|395
0|mampondweni|407|402
0|mampondweni|437|428
0|mampondweni|445|413
0|mampondweni|449|404
0|mampondweni|450|421
0|mampondweni|464|374
0|mampondweni|485|375
0|mamre|355|400
0|manangeni|458|409
0|mancam|450|407
0|mancotsheni|434|399
0|mandabeleni|481|386
0|mandileni|437|398
0|mandileni|445|362
0|mandileni|449|358
0|mandileni|450|359
0|mandlaneni|380|396
0|mandlaneni|431|401
0|mandlaneni|441|402
0|mandleni|460|404
0|mandlovini|451|397
0|mandluntsha|444|423
0|mandundu|441|416
0|manelsdam 1|352|409
0|manelspoort|381|400
0|manfengwini|437|367
0|mangati|434|414
0|mangewangulen|463|383
0|mangola|420|429
0|mangoloaneng|437|350
0|mangolong|442|350
0|mangqabasheni|438|401
0|mangqamzeni|459|369
0|mangwaneni|453|373
0|mangweni|386|467
0|mangweni|398|354
0|mangweni|466|401
0|mangxamfu|460|377
0|mangxongweni|430|398
0|manlatini|497|372
0|manobe|441|357
0|mantanieni|448|420
0|manteku|481|391
0|mantetyeni|428|429
0|mantlaneni|435|420
0|mantshilibeni|437|401
0|mantusini|466|393
0|mantusini|477|392
0|mantusini|478|382
0|manu|442|429
0|manuneni|431|400
0|manxeba|393|354
0|manxelene|442|369
0|manxiwa|438|420
0|manyana|436|435
0|manyosini|444|408
0|manzana|421|400
0|manzana|426|430
0|manzi|453|409
0|manzikahyi|444|414
0|manzimahle|404|395
0|manzimahle|405|395
0|manzimdaka|409|392
0|manzotweni|441|404
0|manzotweni|442|407
0|mapfontein|444|338
0|maphakatlaling|442|354
0|mapheleni|483|367
0|maplotini|434|384
0|mapoki|451|340
0|mapolesene|435|344
0|mapuzi|461|408
0|maqadini|436|399
0|maqadini|459|403
0|maqanyeni|442|371
0|maqanyeni|451|390
0|maqanyeni|457|409
0|maqhinebeni|446|398
0|maqomeni|419|403
0|maqomeni|443|407
0|maqomeni|447|408
0|maqonqweni|396|400
0|maqundane|451|354
0|maqwambini|447|407
0|maqwateni|401|397
0|maqwathini|404|403
0|maqwatini|382|399
0|maqwatini|410|404
0|marais|334|490
0|maraisburg studam|348|394
0|marakaneng|388|352
0|marambeni|451|374
0|marambeni|480|364
0|maramzeni|472|364
0|maramzeni|473|377
0|maranugeni|440|429
0|mareweni|457|392
0|maria linden|438|339
0|mariazell|434|341
0|mariba|384|388
0|marienburg|273|493
0|marina glades|307|499
0|marionvale|369|357
0|markman|335|485
0|marlow|379|385
0|marombe|441|366
0|marsden flats|345|404
0|marshmoor|368|386
0|marshstrand|430|442
0|martindale|369|398
0|martindale|377|383
0|martlesham|345|382
0|marubeni|458|388
0|marwaga|468|359
0|marwatini|443|368
0|marydale|428|384
0|maryland|333|391
0|masakane|431|407
0|masameni|460|394
0|masana|434|404
0|masangweni|392|399
0|masazane|440|433
0|masela|396|449
0|masele|424|421
0|mashata|436|345
0|masimangweni|446|352
0|masimo|372|360
0|masincedane|448|422
0|masiza|448|341
0|maswabantwana|458|371
0|matafana|477|391
0|matafeni|439|352
0|matandela|450|352
0|matane|478|390
0|matanzima|407|392
0|matanzima|434|421
0|matatiela|441|427
0|mateko|444|401
0|mateku|482|382
0|mateleng|436|343
0|mathunzini|426|369
0|matjesfontein|360|475
0|matjiesvlei|367|369
0|matlas|457|334
0|matolanyile|416|405
0|matolweni|427|408
0|matolweni|431|408
0|matolweni|436|409
0|matolweni|441|343
0|matolweni|457|334
0|matombe|476|389
0|matomelas location|389|464
0|matonana|452|410
0|matshaba|394|410
0|matshona|464|370
0|matshona|466|369
0|matshongwe|444|391
0|matunzini|453|414
0|matyatywa|387|402
0|matyeba|446|388
0|matyeni|450|404
0|matyeni|452|360
0|matyhatyhasini|461|366
0|maurice hill|356|477
0|mavaleleni|445|376
0|mavaleleni|469|381
0|mavelebayi|403|352
0|mavundleni|433|400
0|mavundleni|452|373
0|mavundleni|457|333
0|mawotsheni|483|381
0|mawula|456|370
0|mawusheni|407|408
0|mawusheni|413|403
0|mawushweni|421|424
0|maxambeni|442|430
0|maxesibeni|450|364
0|maxwele|446|397
0|may|395|351
0|mayalweni|460|402
0|mayireni|406|407
0|mazeni|479|361
0|mazeppa bay|444|430
0|mazizini|412|409
0|mazizini|437|399
0|mazizini|438|348
0|mazizini|443|414
0|mazizini|443|417
0|mazizini|446|409
0|mbamba|430|414
0|mbandana|478|363
0|mbandana|479|363
0|mbangcolo|445|417
0|mbangweni|456|392
0|mbangweni|462|360
0|mbangweni|469|367
0|mbanyana|450|416
0|mbanyaru|458|408
0|mbashe|431|397
0|mbashe|432|400
0|mbashe|449|418
0|mbashe|449|419
0|mbebe|451|389
0|mbeleni|446|415
0|mbems|387|444
0|mbenge|409|395
0|mbewana|425|411
0|mbewula|442|420
0|mbholompo|439|391
0|mbhongweni|487|372
0|mbhulanja|444|363
0|mbidlana|435|378
0|mbihli|398|347
0|mbilini|427|402
0|mbinja|437|385
0|mbinzana|397|408
0|mbityana|450|420
0|mbizeni|436|359
0|mbizeni|447|366
0|mbobeni|484|361
0|mbobheleni|460|388
0|mbobheni|483|363
0|mbobo|399|343
0|mbodlana|408|396
0|mbodleni|456|364
0|mbokazi|469|388
0|mbokotwana|436|435
0|mbokotwana|449|380
0|mbokotwana|460|382
0|mboleni|430|392
0|mbombo|459|376
0|mbongweni|474|362
0|mbongweni|476|362
0|mbotyi|483|389
0|mboxo school|437|422
0|mboya|439|420
0|mbozi|441|422
0|mbozisa|435|393
0|mbozisa|437|394
0|mbozisa|451|406
0|mbozizeni|470|382
0|mbujini|469|359
0|mbulu|410|417
0|mbulu|410|419
0|mbulukweza|411|420
0|mbumbatsa|447|362
0|mbumbazi|463|357
0|mbutweni|478|359
0|mcambalala|435|366
0|mcamemfene|386|452
0|mcata|435|397
0|mcatuve|476|383
0|mceleni|480|372
0|mcelu|470|376
0|mcelwane|441|431
0|mcelwane|445|416
0|mcelwane|447|415
0|mceula|373|415
0|mcewuli|403|390
0|mcinga|446|423
0|mcizanyetshe|474|383
0|mcleanville|334|490
0|mcoboti mission|478|385
0|mcobotini|477|386
0|mcotsho|407|448
0|mcwangele|382|393
0|mcwangele|434|364
0|mcwati|483|372
0|mdabazweni|464|366
0|mdabukweni|449|366
0|mdakeni|457|354
0|mdantsane|412|449
0|mdantsane n|409|449
0|mdantsane unit 5|410|450
0|mdantsane unit 6|410|449
0|mdeni|404|389
0|mdeni|417|410
0|mdeni|420|399
0|mdeni|426|392
0|mdeni|442|360
0|mdeni|444|406
0|mdeni|447|363
0|mdeni|447|377
0|mdeni|448|406
0|mdeni|454|367
0|mdeni|454|407
0|mdeni|459|352
0|mdikana|459|414
0|mdikane|466|403
0|mdikisweni|475|372
0|mdikisweni|481|370
0|mdikisweni|482|361
0|mdilingwa|435|384
0|mdiliweni|440|406
0|mdina|460|389
0|mdini|465|376
0|mditshwa|446|379
0|mdlokovane|385|351
0|mdolomba|399|452
0|mdumazulu|461|395
0|mdumbi|463|405
0|mdwaka|455|412
0|mdzonga|444|423
0|meadows|379|369
0|mecklenburg|355|392
0|mehloloaneng|443|343
0|mejela|486|371
0|melani|380|441
0|melitafa|446|414
0|melon|312|488
0|melrose|347|470
0|melton|394|465
0|melville park|396|465
0|mendu|449|419
0|mendu|449|420
0|mendwana|451|422
0|meni|475|374
0|mentzrust|382|364
0|menziwe location|392|453
0|meoivlei|357|376
0|merelisa|421|416
0|meriefontein|352|401
0|merino|340|361
0|merino|379|383
0|merinowelk|377|393
0|mevana|445|422
0|mevana|446|422
0|mevana|466|388
0|mewangele|437|378
0|meyershoek|338|404
0|mfabane|460|391
0|mfagusha|456|369
0|mfanta|440|358
0|mfeku|434|427
0|mfezane|439|419
0|mfiki|383|444
0|mfinci|406|350
0|mfinizweni|472|379
0|mfoba|443|359
0|mfula|411|421
0|mfula|441|414
0|mfula|442|414
0|mfula|470|371
0|mfulamde|422|418
0|mfuleni|332|470
0|mfundeni|468|395
0|mfundeni|475|383
0|mfundisweni|475|366
0|mgagasi|426|422
0|mgamnye|458|395
0|mgangweni|422|409
0|mgobhozi|433|431
0|mgodi|456|361
0|mgodini|481|374
0|mgojo|434|420
0|mgojweni|459|401
0|mgoqweni|465|404
0|mgotwane|439|421
0|mgotwane|441|421
0|mgqanga|401|406
0|mgqumangwe|462|363
0|mgubu|475|392
0|mguli|395|351
0|mgume|480|377
0|mgunga|494|372
0|mgwalana|388|463
0|mgwalana|395|389
0|mgwalana|414|395
0|mgwalana|414|396
0|mgwalana|416|397
0|mgwalana mouth|394|469
0|mgwanggweni|454|399
0|mgwedleni|467|372
0|mgweni|442|404
0|mgwenyana|465|393
0|mgxabakazi|471|395
0|mgxobozweni|411|410
0|mgxojeni|451|355
0|mgxumza|401|395
0|mhlabamnyana|449|373
0|mhlahlane|413|406
0|mhlahlane|429|393
0|mhlahlane|439|425
0|mhlahlane|439|426
0|mhlahlane|445|393
0|mhlahlane|460|397
0|mhlakotshane|460|400
0|mhlanga|474|372
0|mhlanga|481|377
0|mhlangala|456|373
0|mhlanganisweni|453|420
0|mhlanganisweni|456|385
0|mhlangeni|456|334
0|mhlangura|458|411
0|mhlani|441|387
0|mhlobo|400|409
0|mhlonyaneni|408|394
0|mhlonyaneni|464|369
0|mhlopekazi|429|400
0|mhlumba|477|378
0|mhluzini|465|363
0|mhlwazini|484|377
0|mianyelwa|489|364
0|mid klipfontein|347|408
0|middelberg|376|383
0|middelburg|313|390
0|middelburg|351|395
0|middelplaas|334|393
0|middelplaat|346|394
0|middelplass|337|384
0|middle mjika|445|387
0|middledrift|384|444
0|middlelwater|333|377
0|middleplass|344|386
0|middleton|342|450
0|middlewater|328|455
0|midros|314|390
0|midshaft|338|372
0|mieliefontein|480|344
0|milan|396|392
0|millard grange|334|490
0|miller|274|455
0|milner|384|379
0|milton|308|485
0|milwa|430|422
0|mimosa|304|482
0|minnehaha|300|469
0|mishini|434|407
0|missionvale|332|488
0|mistymount|454|392
0|mitford|367|410
0|mitford park|353|460
0|mjaliswa|462|383
0|mjamkhulu|425|430
0|mjanyana|424|404
0|mjelweni|463|364
0|mjelweni|484|382
0|mjika|445|387
0|mjikelweni|449|360
0|mjikelweni|451|364
0|mjikweni|448|411
0|mjikweni|449|378
0|mjila|461|364
0|mjilana|456|374
0|mjilikazi|456|374
0|mjombela|483|381
0|mkambati|490|381
0|mkambati|491|381
0|mkamela|485|379
0|mkamela|485|380
0|mkandlwini|481|359
0|mkangisa|464|357
0|mkangiso|461|394
0|mkankomo|486|376
0|mkanzi|418|397
0|mkanzini|472|394
0|mkapusi|388|394
0|mkapusi|389|393
0|mkata|470|383
0|mkatazo|454|414
0|mkemane|457|360
0|mkemani|457|356
0|mkhonqo|460|369
0|mkhuhlane|452|353
0|mkonjana|395|409
0|mkuhlu|449|423
0|mkuhlu|449|424
0|mkukwini|400|410
0|mkunjana|429|401
0|mkunyazo|407|352
0|mkwinti|413|410
0|mlambondaba|481|359
0|mlamlankunzi|433|363
0|mlamli|401|351
0|mlengana|462|392
0|mlilweni|451|358
0|mlungisi|408|387
0|mmangonkone|445|383
0|mmangweni|404|393
0|mmangweni|409|394
0|mmangweni|434|396
0|mmangweni|441|408
0|mmangweni|461|380
0|mmelwane|452|407
0|mnambithi|457|367
0|mnambiti|484|372
0|mnandi|439|416
0|mncane|480|375
0|mnceba|457|335
0|mncotsho|406|449
0|mncwasa|453|407
0|mncwasa|457|413
0|mndundu|439|428
0|mndwaka|456|413
0|mneketshe|470|377
0|mnenemba|429|433
0|mngampunzi|462|402
0|mngazana|458|396
0|mngazana|463|366
0|mngazana|467|396
0|mngcefeni|469|368
0|mngceleni|450|388
0|mngcipongweni|467|369
0|mngeangatelo|454|412
0|mngh|439|382
0|mngoesha|394|445
0|mngomane|481|371
0|mngqalasini|429|434
0|mngungundlovu|495|372
0|mngwemnyama|462|367
0|mnqaba kulile|388|448
0|mnqanda|452|405
0|mnqunyana|456|372
0|mnqwane|471|360
0|mntintloni|413|394
0|mntla|427|423
0|mntla|435|429
0|mnxe|407|391
0|mnyameni|387|436
0|mnyameni|428|431
0|mnyameni|387|435
0|mnyibashe|417|416
0|mnyolo|431|391
0|modderbult|375|389
0|modena|370|376
0|moeaneng|439|344
0|moedershuis|426|442
0|mofu|432|425
0|mohoabatsana|436|349
0|mohoabatsana|437|348
0|mokhesi|399|350
0|molteno|362|386
0|monarch|436|402
0|monderbult|358|393
0|mondplaas|313|490
0|monkhankhaneng|446|337
0|montagu|334|360
0|monzi park|425|444
0|mooigelegen|358|369
0|mooigelegon|358|370
0|mooihoek|352|360
0|mooihoek|374|368
0|mooiplaas|367|369
0|mooiplaas|372|363
0|mooipoort|336|401
0|mooivlei|345|376
0|mooivlei|376|372
0|moorespost|446|373
0|moqhobi|440|338
0|moreson|368|384
0|moreson|370|384
0|moreson|378|370
0|morester|346|390
0|morganville|431|438
0|morgenson|384|354
0|morgenzon|365|395
0|morning sun|360|410
0|moroka|438|359
0|moroka|438|360
0|mortimer|337|426
0|mosenene|442|338
0|motherwell|334|484
0|motherwell 4|334|485
0|motley|432|341
0|mount arthur|390|398
0|mount ayliff|469|362
0|mount blazes|456|410
0|mount bleak|472|383
0|mount carmel|374|362
0|mount frere|456|366
0|mount hargreaves|446|345
0|mount hope|422|373
0|mount hope|468|380
0|mount nelson|476|384
0|mount plaisir|446|337
0|mount pleasant|452|416
0|mount pleasant|332|493
0|mount prospect|398|349
0|mount road|334|491
0|mount snell|378|437
0|mount stewart|292|458
0|mount view|389|409
0|mount zion|484|362
0|mountain home|486|339
0|mountain view|323|489
0|mountford|426|435
0|mousa|371|426
0|mowa|468|364
0|mowa|470|364
0|moyeni|436|383
0|moyeni|438|398
0|moyeni|441|366
0|moyeni|455|367
0|moyeni|457|332
0|moyeni|457|336
0|mozana|401|461
0|mpafeni|445|403
0|mpahlanas|399|440
0|mpahleni|420|419
0|mpako|455|408
0|mpamba|459|356
0|mpamba|466|400
0|mpambu|450|410
0|mpame bos|458|415
0|mpandela|438|399
0|mpapela|453|407
0|mpeko|387|467
0|mpeko|441|394
0|mpekweni|387|468
0|mpekweni|393|470
0|mpemba|460|366
0|mpendla|457|363
0|mpendle|443|369
0|mpendle|448|364
0|mpeni|478|357
0|mpentse|432|432
0|mpeshewa|431|406
0|mpetsheni|444|373
0|mpetu|425|437
0|mpharane|438|340
0|mpharane|439|356
0|mphehla|443|368
0|mpindweni|432|399
0|mpindweni|449|391
0|mpindweni|450|367
0|mpindweni|453|403
0|mpindweni|457|405
0|mpindweni|458|376
0|mpindweni|459|406
0|mpindweni|461|368
0|mpisini|468|368
0|mpola|454|361
0|mpolweni|445|416
0|mpolweni|481|383
0|mpondombini|479|386
0|mpongweni|457|370
0|mpotula|391|407
0|mpozolo|447|418
0|mpozolo|449|418
0|mpukane|440|375
0|mpuku|437|412
0|mpuluse|428|420
0|mpumaze|452|375
0|mpumaze|473|376
0|mpume|448|422
0|mpume|449|422
0|mpunga|407|401
0|mpungutyana|456|356
0|mpunzana|444|403
0|mpunzana|445|403
0|mputhi|430|414
0|mputi|433|397
0|mqabo|414|393
0|mqandanto|444|385
0|mqanduli|448|403
0|mqekezweni|437|400
0|mqekezweni|439|399
0|mqele|452|412
0|mqemeni|443|402
0|mqeni|487|370
0|mqinda|444|420
0|mqokrweni|438|403
0|mqokweni|463|358
0|mqonci|425|409
0|mqonci|427|410
0|mreshaneni|485|379
0|mrwatyeni|442|361
0|msele|434|424
0|mseleni|484|378
0|msengeni|442|420
0|msikaba|435|435
0|msikaba|478|378
0|msingizane|430|356
0|msintsini|398|454
0|msobomvu|379|439
0|msukeni|459|408
0|msulugwa|392|446
0|mt prospect|343|434
0|mtakatye|465|404
0|mtakatye|465|405
0|mtaleni|422|411
0|mtambalala|477|392
0|mtamvuna|486|359
0|mtayise|489|372
0|mtebele|387|409
0|mtebelezi|451|394
0|mtentu|439|404
0|mthatha|449|394
0|mthentu|437|406
0|mthonjeni|387|461
0|mthonjeni|407|401
0|mthonjeni|457|368
0|mtingwevu|405|398
0|mtingwevu|405|399
0|mtingwevu|408|400
0|mtini|430|395
0|mtogazi|455|416
0|mtokwane|455|402
0|mtombe|460|386
0|mtombe location|396|455
0|mtonga|429|407
0|mtonjana|459|396
0|mtonjeni|396|405
0|mtonjeni|399|410
0|mtonjeni|441|428
0|mtonjeni|487|378
0|mtontsasa|481|378
0|mtozelo|447|371
0|mtshabe|412|406
0|mtshanyana|408|403
0|mtshayeleni|448|417
0|mtshazi|457|368
0|mtshekelweni|452|412
0|mtshekelweni|475|371
0|mtsheko|390|400
0|mtsila|459|357
0|mtukukazi|468|373
0|mtumasi|443|351
0|mtumbane|475|396
0|mtwaku|421|418
0|mtwaku|432|435
0|mtwaku|439|431
0|mtwaku|474|374
0|mtwaku|422|418
0|mtyintyin|399|407
0|mtyintyini|399|407
0|mtyolo|397|451
0|mtyu|458|393
0|mungisi|408|387
0|munjana|430|400
0|munyu|431|409
0|munyu|433|410
0|murrayskop|347|362
0|musong|405|349
0|mvasini|452|403
0|mvenyane|457|351
0|mvenyane|465|366
0|mvenyane|466|366
0|mvezo|439|409
0|mvimvane|476|381
0|mvukazi|468|390
0|mvume springs|467|393
0|mvumelwano|449|368
0|mvumelwano|452|378
0|mvusi|444|358
0|mxambule|452|404
0|mxatule|409|396
0|mxegwini|447|357
0|mxotyelwa|480|373
0|myemaneni|450|353
0|mywashu location|399|453
0|mzalwaneni|465|365
0|mzantsi|436|422
0|mzazi|423|425
0|mzembe|459|373
0|mzilanga|469|394
0|mzintlavana|474|387
0|mzintlavana|475|386
0|mzinya|436|407
0|mziphewi|421|428
0|mzondeki|407|354
0|mzonyane|463|404
0|mzumbane|464|381
0|mzuzanto|452|373
0|mzwakazi|467|371
0|mzwini|422|440
0|nahoon|418|451
0|naledi|389|353
0|namaga|362|368
0|nantsana|435|436
0|natala|464|360
0|naudely|383|358
0|nayijele|436|382
0|nayisifili|444|409
0|ncabasa|385|452
0|ncabasa|384|451
0|ncaluken|429|387
0|ncalukeni|390|397
0|ncalukeni|423|440
0|ncalukeni|425|441
0|ncalukeni|431|428
0|ncalukeni|439|422
0|ncalukeni|451|378
0|ncambalala|430|357
0|ncambedlana|449|393
0|ncambedlana|456|399
0|ncambele|447|390
0|ncanaha|346|477
0|ncanaseni|448|404
0|ncata|440|432
0|ncata|441|433
0|ncedana|437|423
0|ncedane|460|399
0|ncembezana|445|410
0|ncembu|435|385
0|ncenjane|422|422
0|ncera|380|444
0|ncera pezula|382|441
0|ncerana|435|433
0|ncerana|435|434
0|ncfilukeni|439|370
0|nciba|426|432
0|ncihana|445|410
0|nciniba|457|355
0|ncise|444|393
0|ncizele|436|435
0|ncoha flats|412|403
0|ncolora|452|384
0|ncolosi|445|380
0|ncome|445|356
0|ncome|447|343
0|ncora|411|403
0|ncora|413|399
0|ncora|413|402
0|ncoti|448|370
0|ncumbe|461|374
0|ncuncuzo|407|406
0|ncunteni|457|364
0|ndakana|461|378
0|ndakeni|444|368
0|ndakeni|445|361
0|ndakeni|461|360
0|ndakeni|462|361
0|ndawana|472|328
0|ndesi|437|409
0|ndevana|403|448
0|ndezebe|446|378
0|ndibela|435|405
0|ndikini|466|359
0|ndindini|487|383
0|ndlovana|454|409
0|ndlovu|484|368
0|ndlunkulu|433|392
0|ndofela|400|344
0|ndokwane|433|397
0|ndotshanga|425|427
0|nduka|421|400
0|nduku|446|420
0|nduku|450|420
0|ndulini|414|409
0|ndulini|440|411
0|ndulini|446|350
0|ndulini|469|385
0|ndumakude|468|396
0|ndumangeni|379|399
0|ndundumeni|434|400
0|ndunge|487|363
0|ndungunya|404|353
0|ndungunyeni|464|407
0|nduveni|424|432
0|ndwalane|470|389
0|ndwana|471|368
0|ndzongiseni|468|360
0|neave|333|490
0|nebo|383|372
0|nelani|434|381
0|nelsig|318|435
0|nenga|461|409
0|new brighton|459|411
0|new brighton|334|489
0|newlands|335|472
0|newlands|411|447
0|newton park|333|491
0|newtondale|387|466
0|ngabangu|399|437
0|ngabara|446|421
0|ngabeni|469|356
0|ngadla|445|427
0|ngai school|427|420
0|ngangelizwe|449|395
0|ngapezulu|430|392
0|ngaphantsi|402|407
0|ngaphezulu|441|401
0|ngcacu|425|401
0|ngcatembeni|449|411
0|ngcele|440|376
0|ngcenduna|457|406
0|ngcepeni|459|372
0|ngcilibanzi|452|402
0|ngcingwane|433|417
0|ngcitshana|459|391
0|ngcizele|442|427
0|ngcizele|450|429
0|ngcobo|420|397
0|ngcolokeni|453|374
0|ngcoya|467|386
0|ngcozana|455|360
0|ngcuka|393|400
0|ngculu|415|418
0|ngcwanguba|457|407
0|ngcweleni|474|370
0|ngcweni|438|431
0|ngdilwe|437|350
0|ngede|433|433
0|ngele|446|368
0|ngenu|374|440
0|ngingqini|436|390
0|ngingqini|436|433
0|ngingqini|445|426
0|ngobe|376|441
0|ngobe location|376|442
0|ngobozana|475|385
0|ngoele|381|444
0|ngojini|376|420
0|ngojini|453|413
0|ngojini|476|382
0|ngojn|417|404
0|ngongeolweni|465|402
0|ngonjaneni|435|350
0|ngonyama|382|397
0|ngonyama|384|399
0|ngonyama|409|405
0|ngonyameni|457|367
0|ngowaneni|442|370
0|ngowangi|453|392
0|ngozana|423|426
0|ngpandulo|475|372
0|ngqageni|438|425
0|ngqakayi|448|416
0|ngqakayi|459|409
0|ngqamakhwe|418|419
0|ngqanda|392|397
0|ngqangqaka|441|417
0|ngqantsingana|441|422
0|ngqaqini school|438|426
0|ngqatyana|450|414
0|ngqawara|452|363
0|ngqayi|439|365
0|ngqayi|440|368
0|ngqeleni|457|397
0|ngqeleni|475|370
0|ngqobotshane|463|369
0|ngqokoto|426|401
0|ngqolowa|384|450
0|ngqolowa|385|449
0|ngqongweni|464|395
0|ngqotsini|474|392
0|ngqowa|389|467
0|ngqubusini|455|381
0|ngqumane|447|403
0|ngqumani|463|394
0|ngqungf|440|404
0|ngqungu|447|405
0|ngquru|432|402
0|ngqutura|424|409
0|ngqwabeni|474|375
0|ngqwaneni|444|368
0|ngqwangu|471|394
0|ngqwara|447|401
0|ngucini|476|371
0|ngukwe|482|333
0|ngumngum|443|406
0|ngundani|460|374
0|ngundusa|433|427
0|ngunduza|441|432
0|ngunza|425|421
0|ngwabeni|377|442
0|ngwane|447|423
0|ngwangwane|430|397
0|ngwangweni|447|402
0|ngwara|440|429
0|ngwebelele|423|431
0|ngwegweni|469|359
0|ngwekazana|461|360
0|ngwekazana|461|361
0|ngwelombaso|485|361
0|ngwemnyama|456|380
0|ngwemnyama|457|380
0|ngwenyeni|459|404
0|ngwetsheni|451|361
0|ngwevana|448|391
0|ngxabangu|406|404
0|ngxakolo|454|375
0|ngxalathi|425|424
0|ngxangxasi|426|393
0|ngxaza|438|379
0|ngxaza|439|379
0|ngxazana|439|353
0|ngxeko|428|400
0|ngxingweni|428|353
0|ngxingweni|434|399
0|ngxingweni|447|358
0|ngxingxolo|422|441
0|ngxoto|439|374
0|ngxutyana|441|425
0|ngxutyana|442|426
0|niagara|436|367
0|nie te ver|332|471
0|nieu bethesda|297|405
0|nieujaarsfontein|480|342
0|nikwalini|454|414
0|niyona|448|360
0|njaboya|438|366
0|njekeni|420|414
0|njeni|438|400
0|njeni|455|360
0|njikelweni|435|352
0|njingini|430|431
0|njiveni|461|404
0|njwaxa|381|447
0|nkadi|453|336
0|nkalweni|393|389
0|nkalweni|439|407
0|nkalweni|440|363
0|nkalweni|442|361
0|nkalweni|446|406
0|nkamasana|446|379
0|nkanga|436|425
0|nkanga|462|389
0|nkangala|438|365
0|nkanje|468|357
0|nkanti|474|385
0|nkantini|458|404
0|nkantolo|482|360
0|nkantsweni|481|362
0|nkantswini|480|361
0|nkanya|454|417
0|nkanya|455|418
0|nkaus|440|338
0|nkaweni|446|347
0|nkawukazi|444|428
0|nkawulweni|457|350
0|nkelekete|442|420
0|nkodusweni|476|392
0|nkolonga|393|404
0|nkomfeni|408|410
0|nkondla|429|397
0|nkondlo|430|398
0|nkonjane|449|420
0|nkonkobe|380|400
0|nkopane|388|353
0|nkukhwana|434|429
0|nkungwini|447|369
0|nkungwini|455|357
0|nkunzimbini|481|383
0|nkupelweni|446|350
0|nkwalini|448|406
0|nkwazini|459|365
0|nkwenkwana|428|401
0|nkwenkwazi|413|395
0|nkwenkwezi|380|476
0|nkxini|393|409
0|noagashoogte|308|472
0|nobhokhwe|415|407
0|nobumba|386|463
0|nocwane|447|421
0|noeza|448|424
0|nogeya|462|380
0|noholoza|386|398
0|noizela|442|427
0|nokomis|422|410
0|nomadamba|413|400
0|nomadi|471|395
0|nomadolo|457|403
0|nomaheya|423|417
0|nomathamasanqa|338|473
0|nomcama|458|406
0|nomhala|443|380
0|nomkolokoto|460|354
0|nomlacu|484|363
0|nomonde|362|386
0|nonyembesi|427|433
0|nonyembezi|429|431
0|nooitgedacht|386|454
0|nooitgedacht|445|394
0|noordelike haasfontein|366|407
0|noordhoek|336|495
0|noorsekloof|310|494
0|noorshoek|305|482
0|north end|334|490
0|north hill|310|478
0|northdowns|333|489
0|notcliffe park|359|410
0|notintsila|463|400
0|nottingham|389|399
0|nousi|436|433
0|noxova|461|399
0|nozala|379|396
0|noziyongwana|446|380
0|nqabane|433|406
0|nqabane|435|407
0|nqabane|451|418
0|nqabara|435|414
0|nqabarha|449|425
0|nqabeni|474|335
0|nqabeni|481|366
0|nqadu|447|388
0|nqakamatye|455|398
0|nqakanqa|458|415
0|nqalweni|451|358
0|nqamakwe|422|420
0|nqanda|432|417
0|nqantosi|431|394
0|nqaqumbe|478|384
0|nqati|433|398
0|nqcekuma|444|403
0|nqentsu|463|407
0|nqinayo|402|410
0|nqolo nqolo|390|437
0|nqoma|443|362
0|nqumeya|389|441
0|nqunduza|434|426
0|nquntsi|393|453
0|nququ|405|402
0|nqusi|435|431
0|nqutuha|424|411
0|nqutwaneni|427|400
0|nsikeni|477|335
0|nsimbakazi|447|420
0|ntabamakwenkwe|431|402
0|ntabangcuka|465|403
0|ntabankulu|467|368
0|ntabantsimbi|460|390
0|ntabatsewu|446|344
0|ntabazwe|458|360
0|ntabelanga|447|383
0|ntabeliza|437|396
0|ntabeni|434|398
0|ntabeni|439|362
0|ntabeni|439|404
0|ntabenkomo|462|367
0|ntaberu|430|351
0|ntabezulu|486|373
0|ntaboduli|443|366
0|ntabozuko|405|447
0|ntafufu|475|390
0|ntakwendlcla|418|401
0|ntatweni|461|400
0|ntatyaneni|435|367
0|ntengisani|441|423
0|ntentula|484|382
0|nthlabane|437|418
0|nthlahlane|488|376
0|nthlonyana|449|413
0|ntibane|430|396
0|ntibane|431|397
0|ntibane|457|358
0|ntibane|462|402
0|ntile|474|391
0|ntilini|435|397
0|ntilini|435|404
0|ntilini|435|432
0|ntilini|436|427
0|ntilini|443|427
0|ntilini|447|420
0|ntlabathini|432|427
0|ntlabeni|454|360
0|ntlahlana|446|425
0|ntlakwedlela|435|396
0|ntlambashe|469|372
0|ntlambonkulu|423|422
0|ntlamvukazi|482|359
0|ntlangano|450|421
0|ntlanjeni|459|408
0|ntlanjeni|467|393
0|ntlanomfula|452|364
0|ntlanzini|445|426
0|ntlavini|471|358
0|ntlavukazi|482|384
0|ntlaza|460|393
0|ntlaza mission|461|393
0|ntlekiseni|440|402
0|ntlenzi|477|368
0|ntloko|386|464
0|ntlonyana|449|415
0|ntlonyana|454|419
0|ntlonyane|450|414
0|ntloselo|489|369
0|ntlukuhla|436|394
0|ntontela|466|382
0|ntshamanzi|462|365
0|ntshamate|477|390
0|ntshangase|451|420
0|ntshatshongo|439|416
0|ntsheleni|460|375
0|ntshigo|446|381
0|ntshilini|462|407
0|ntshingeni|464|400
0|ntshinindeni|381|397
0|ntshongweni|454|362
0|ntsikizini|393|448
0|ntsila|449|390
0|ntsimba|432|406
0|ntsimbakazi|447|419
0|ntsimbini|449|368
0|ntsimbini|453|414
0|ntsimbini|460|405
0|ntsimbini|468|390
0|ntsimbini|468|394
0|ntsimeko|447|355
0|ntsinga|400|392
0|ntsingisi|488|366
0|ntsitshana|454|408
0|ntsizwa|465|359
0|ntsonyini|465|394
0|ntsubane bosboustasie|481|386
0|ntsukandihlale|447|368
0|ntsundwane|464|401
0|ntsundwane|464|402
0|ntubeni|449|423
0|ntwashini|425|399
0|ntwashwini|419|407
0|ntwenka|441|382
0|ntwenka|458|372
0|ntywenka|440|376
0|ntywenka|442|378
0|nuweplaas|261|483
0|nxaxo|435|430
0|nxaxo mouth|439|435
0|nxelesa|408|404
0|nxotshana|432|352
0|nxotsheni|458|387
0|nxuze|470|379
0|nyalasa|409|398
0|nyalingeni|453|365
0|nyana|373|420
0|nyandeni|455|388
0|nyangweni|460|406
0|nyaniso|447|351
0|nyanisos|389|461
0|nyanisweni|448|368
0|nyanzela|457|366
0|nyareni|475|381
0|nyatyora location|398|453
0|nyegqeni|461|369
0|nyegqili|459|371
0|nyiweni|460|364
0|nymanskraal|377|385
0|nyokana|440|423
0|nyokweni|479|364
0|nyosini|460|363
0|nyumaga|429|435
0|nyumaga|430|434
0|nyushwini|451|367
0|nyutura|433|433
0|nywara|433|409
0|nywara|434|408
0|nzimankulu|383|400
0|nzimankulu|470|378
0|nzombane|482|341
0|nzondeni|472|388
0|oakancu|433|395
0|oaklands|364|374
0|oaklands|410|404
0|oakleigh|430|369
0|oatlands|338|372
0|ocean view|422|447
0|oconnors camp|435|340
0|old bunting|463|397
0|old green river|393|448
0|old idutywa|434|411
0|old morley|456|407
0|oliewenberg|350|369
0|oliewenkloof|375|365
0|olifants kop|336|479
0|oliviersrust|435|360
0|omdraai|331|375
0|onder smoordrif|342|447
0|ongelegen|255|482
0|onverwacht 2|360|385
0|onverwag|341|370
0|onverwagslaagte|293|488
0|ooriogspos|356|351
0|oorlogspoort|381|381
0|orange grove|450|396
0|orange grove|474|392
0|orange grove|414|453
0|orangesig|374|366
0|orangia|332|365
0|orel|398|396
0|osberg|351|396
0|osfontein|359|385
0|osnek|332|379
0|otterburn|455|336
0|otterford|313|484
0|ou bokkraal|371|369
0|ou tol|389|355
0|oubosrand|284|493
0|oubosstrand|284|496
0|oudedag|350|356
0|oudelkraal|373|400
0|ouplass|366|478
0|outspan|376|358
0|outubeni|386|452
0|oviston|340|357
0|oyster bay|300|500
0|paardekraal|427|385
0|paballong|439|346
0|pakati|445|414
0|palmerton|474|382
0|palmietfontein|347|405
0|palmietfontein|403|346
0|palmskop|345|378
0|pama|401|396
0|pamlaville|459|333
0|paradise beach|309|497
0|paradys|363|375
0|paradys|404|385
0|park ridge|416|453
0|parkside|332|490
0|parsons hill|334|490
0|patankala|455|414
0|patensie|306|483
0|paterson|348|470
0|patos kop location|396|462
0|patulwenis|387|442
0|pearston|318|435
0|peddie|389|460
0|peelton|402|442
0|peelton|401|443
0|pelandaba|405|355
0|pelgrims rust|340|382
0|pellsrus|310|495
0|pen hoek|406|351
0|peninsula|378|408
0|penryn|365|387
0|pera ii|395|464
0|perhamdown|396|389
0|perridgevale|333|490
0|perserance|332|410
0|petersburg|311|424
0|petits hill|263|472
0|pewuleni mission|387|447
0|phakamisa|401|449
0|phangindela|447|403
0|pheuleni|386|448
0|phezukwamawa|456|385
0|philipsrust|428|358
0|phillipsdale|426|403
0|phitshini|446|362
0|pholile|439|365
0|phuthing|438|338
0|pie hock|352|369
0|pifane|454|355
0|piffway|375|470
0|pilgrimsrust|378|371
0|pine tops|428|441
0|pirie|392|443
0|pirie mission|393|443
0|plaaffontein 1|341|385
0|plaatfontein|343|385
0|plaatfontein|384|367
0|platana|434|364
0|pleasant view|341|393
0|pleisterkraal|350|368
0|polite|443|347
0|pollockshaws|334|484
0|pontsene|451|337
0|pontseng|442|347
0|poortjie|347|357
0|poortjie|376|383
0|poplar farm|402|353
0|populierplaas|328|455
0|port alfred|380|476
0|port elizabeth airport|335|492
0|port grosvenor|489|385
0|port saint johns|476|395
0|posini|387|456
0|pote|457|331
0|potlo|440|337
0|potsdam|408|449
0|preslies bay|466|406
0|pretoria|442|361
0|primgradia|372|393
0|printso|430|353
0|proceshoek|352|410
0|prospect|452|410
0|prospect vale|332|476
0|puffadder|476|369
0|pulangweni|429|396
0|punzana location|401|454
0|puzana|422|440
0|qabangeni|478|363
0|qabeni|468|361
0|qaga|395|450
0|qakazana|440|418
0|qamangeni|476|378
0|qamata|400|410
0|qamata poort|401|409
0|qamdobowa|388|453
0|qamnyana|382|457
0|qandu|466|400
0|qangu|456|393
0|qangui|459|361
0|qaqane|408|401
0|qasa|478|369
0|qatywa|455|416
0|qatywa|455|417
0|qawukeni|445|425
0|qawukeni|449|407
0|qawukeni|478|381
0|qazini|446|426
0|qebe|420|391
0|qelane|447|391
0|qeto|388|465
0|qhankqu|447|366
0|qhemegha|402|344
0|qhoehane|432|354
0|qhotira|445|367
0|qhumanco|414|402
0|qiba|409|387
0|qiba|412|387
0|qina|427|429
0|qineni|394|410
0|qingqolo|451|402
0|qiti|462|394
0|qiti|463|393
0|qitsi|418|405
0|qitsi ndlunkulu|419|409
0|qiya|442|405
0|qobong|433|365
0|qoboqobo|429|428
0|qoboshane|405|347
0|qokama|431|408
0|qokama|461|401
0|qokolweni|440|375
0|qokolweni|449|399
0|qolombana|448|389
0|qolora|431|433
0|qolora|431|434
0|qolora|435|437
0|qolora|472|375
0|qolora mouth|435|437
0|qolweni|413|405
0|qolweni|440|401
0|qolweni|440|425
0|qombe|439|411
0|qombolo|427|434
0|qonce|399|447
0|qoqodala|383|400
0|qora|429|416
0|qora|429|419
0|qora|429|421
0|qora mouth|445|429
0|qota|428|400
0|qota|449|398
0|qotira|445|380
0|qotira|446|367
0|qozeleni|441|401
0|quacha|292|481
0|quaggafontein|368|405
0|quakeni location|393|453
0|quarrelbrook|365|403
0|qubeni|442|408
0|queens mercy|440|339
0|queensberry bay|424|447
0|queensdale|384|405
0|queenstown|380|407
0|qugqwaru|383|395
0|quidlana|446|362
0|quigney|417|453
0|quko valley|426|439
0|qulungashe|443|374
0|qumas|384|442
0|qumbu|452|376
0|qunu|442|402
0|qunubeni|453|366
0|qurana|443|376
0|qutsuma|436|360
0|qutubeni|397|402
0|qutubeni|421|394
0|qutyini|417|394
0|qwaninga|433|420
0|qwelana|437|390
0|qwili qwili|411|422
0|raden|367|368
0|ramas gate|453|331
0|ramatee|439|368
0|ramra|442|416
0|randfontein|367|379
0|rautenbach|316|482
0|ravenscroft|460|372
0|ravensworth 2|368|355
0|ravinia|272|486
0|rawutini|465|391
0|rawutini|467|391
0|rebelskloof|405|389
0|red hill|429|424
0|redclyffe|257|482
0|redhouse|333|486
0|redoubt|491|366
0|reed park|422|372
0|relegwini|435|398
0|renosterfontein|333|459
0|retiefville|334|490
0|retreat|383|407
0|retreat|473|393
0|review|334|407
0|rheboksfontein|343|358
0|rheeboksfontein|343|356
0|rhenosterfontein|338|381
0|rhenosterhoek 1|367|404
0|rhodes|419|361
0|rhodesia|442|364
0|riebeek|346|397
0|riebeek oos|354|460
0|rietbron|246|448
0|rietfontein|349|392
0|rietfontein 3|383|362
0|rietgat|367|397
0|rietpoort|353|369
0|rietrivier|385|475
0|rietvlei|486|350
0|rietvlei|372|370
0|rini|461|411
0|risler|431|360
0|river view|331|408
0|river view|473|397
0|river view|495|344
0|riverbend|386|454
0|riverdale|347|398
0|rivermead|435|414
0|riversea|315|491
0|riverside|369|404
0|riverside|399|395
0|riverview|443|413
0|roamers rest|442|341
0|robertsdale|383|387
0|rock cliff|407|354
0|rockcliff|381|390
0|rockdale|291|490
0|rockdale|336|406
0|rockdale|368|363
0|rockdale|394|352
0|rockdale|459|380
0|rockhaven|440|341
0|rocklands|407|455
0|rocklyn|362|388
0|rockville|435|412
0|rockville|477|368
0|rockwood|425|437
0|rocky fountain|381|404
0|rocky ridge|432|438
0|rocky valley|428|405
0|roda|404|409
0|rodana|392|408
0|rode|398|455
0|rode|461|362
0|rodenia|339|407
0|roma|424|398
0|romance|379|389
0|romans laagte|370|417
0|romansfontein|358|392
0|romansfontein|359|390
0|rombityi|476|381
0|rondefontein|381|365
0|rondekop|370|398
0|rondezvous|354|401
0|rooihoogte 2|375|379
0|rooikop|353|382
0|rooikop|359|389
0|rooiplass|363|379
0|rooipoort|342|377
0|rooipoort|351|364
0|rooipoort|370|379
0|rooirand|377|408
0|rooiwal|334|364
0|rooiwal|380|363
0|rosebank|383|380
0|rosedale|369|467
0|rosedale|326|482
0|rosendal|356|366
0|rosendal|363|382
0|rosendal|432|375
0|rosmead|317|390
0|ross common|472|394
0|ross mission|442|392
0|rossdale|454|333
0|rosslands|354|378
0|rossouw|395|377
0|rothmere|450|417
0|rotterdam|334|395
0|round the bend|422|447
0|rowallan park|329|490
0|roxeni|375|442
0|royal alfred acre golf and lifestyle resort|380|477
0|ruigtefontein|343|383
0|rune|435|403
0|rura|386|458
0|rushkar|398|398
0|rushof|362|373
0|rusoord|331|396
0|rusoord|333|408
0|rusoord|337|388
0|rust|382|369
0|rust en vrede|376|376
0|rwantsana|394|406
0|rwantsana|400|400
0|rwantsana|427|426
0|rwantsana|459|361
0|rwantsana|466|372
0|rwantsana|473|369
0|rwantsini|435|415
0|rwegweni|441|413
0|saaiplaas|355|393
0|saamwerk|365|353
0|sabungeni|457|365
0|sada|378|419
0|saint albans mission|421|404
0|saint barnabas|392|352
0|saint columbus|458|331
0|saint cuthberts|443|382
0|saint francis|435|345
0|saint gabriel|409|389
0|saint georges strand|336|486
0|saint gregorys|477|334
0|saint leonards|481|335
0|saint marks|398|411
0|saint matthews|391|437
0|saint michaels|401|348
0|saint michaels mission|393|392
0|saint patricks|397|410
0|sakute|432|364
0|salem|366|471
0|salsoneville|331|488
0|sanddrif|276|492
0|sandile|404|458
0|sandkraalspoort|277|463
0|sandland|298|480
0|sandokazi|448|365
0|sandvlakte|283|476
0|sandvlei|368|391
0|sangoni|449|398
0|sangqu|445|369
0|santombe|469|362
0|santombe|458|335
0|saphukanduka|462|364
0|saphukanduka|463|363
0|sapompolo|445|373
0|sapulandake|435|366
0|sardinia bay|295|494
0|saweto on sea|331|487
0|sawutiya|373|418
0|schaapkraal|358|410
0|schalkwykskraal|336|359
0|schauder|333|490
0|schauderville|333|490
0|schoemanskraal|376|392
0|schoombee|330|388
0|schoonbeeksfontein|341|386
0|schoongozicht|369|434
0|schornville|398|448
0|scotswood|328|490
0|sea view|326|494
0|sea view|456|416
0|sea view|458|413
0|sea view|479|392
0|sea view|497|372
0|sea vista|307|500
0|seafield|386|474
0|seagulls|436|437
0|seaview water park|423|442
0|sekgutlong|437|364
0|seku|431|429
0|selborne|444|393
0|semonkong|440|346
0|sentse|396|455
0|sentubi|426|393
0|seplan|401|399
0|serfontein|352|399
0|setabataba|432|353
0|setebe|441|406
0|sethathi|438|347
0|seven fountains|360|470
0|sewefontein|338|376
0|sewefontein|348|381
0|sewefontein|354|387
0|sewefontein 1|350|362
0|sewefontein 2|348|363
0|seymour|376|434
0|shawbury|454|379
0|sheldon|343|452
0|shenstone|366|480
0|sheshego fingo|378|448
0|sheshegu|430|416
0|sheshegu|445|392
0|shilabeni|433|401
0|shixini|443|424
0|sholora|447|414
0|shukenxa|436|399
0|shukuna|441|373
0|shwele shwele|402|461
0|siberia|447|346
0|sibhozweni|458|363
0|sicwenza|477|376
0|sidadeni|447|357
0|sidakeni|390|395
0|sidakeni|449|353
0|sidakeni|463|374
0|sidakeni|470|356
0|sidakeni|470|357
0|sidanda|462|401
0|sidanga|490|371
0|sidbury|355|469
0|sidubi poort|402|412
0|sidutyini|401|410
0|sidwadweni|379|395
0|sidwadweni|450|384
0|sidwadweni|450|385
0|sidwell|334|490
0|sieraadsfontein|361|386
0|sifondile|407|388
0|sigangeni|410|397
0|sigangeni|415|402
0|sigangeni|429|395
0|sigingeni|461|358
0|siginggini|437|367
0|sigingini|418|399
0|siginqini|410|389
0|sigitini|421|415
0|sigodini|439|358
0|sigodlweni|482|372
0|sigoga|444|346
0|sigubudweni|438|395
0|sigubudwini|407|401
0|sigubudwini|409|408
0|sigubudwini|438|396
0|sigundwaneni|453|364
0|sihlabeni|441|398
0|sihlahleni|473|369
0|sihleza|482|346
0|sihlitho|473|386
0|sihlonyaneni|470|367
0|sihlonyaneni|473|368
0|sihom|387|396
0|sijika|458|365
0|sijoka|446|348
0|sikelo|484|363
0|sikelweni|468|403
0|sikemane|468|363
0|sikewini|458|336
0|sikhepheni|444|363
0|sikhetlane|441|344
0|sikhulu|460|365
0|sikobeni|407|411
0|sikobeni|418|398
0|sikobeni|423|412
0|sikobeni|441|396
0|sikobeni|454|376
0|sikolweni|439|408
0|sikolweni|473|369
0|sikungwini|421|391
0|sikweni|476|361
0|sileni|461|391
0|silevini|435|399
0|silindini|440|356
0|silindini|466|360
0|silvermere|353|355
0|silverstream|362|378
0|silverstream|431|432
0|sinangwana|469|401
0|singangala|427|431
0|singeni|399|407
0|singeni|440|382
0|singeni|449|419
0|singumeni|430|386
0|sinqungweni|444|375
0|sinxago|442|374
0|sinyaqa|457|361
0|sipambo basin|405|355
0|sipaqeni|475|372
0|sipetu|476|360
0|sipezini|474|376
0|sipilini|456|366
0|sipolweni|470|358
0|sipundu|466|364
0|siqhingeni|457|362
0|siqikini|453|401
0|siqingeni|460|354
0|siqitini|402|409
0|siqitini|413|399
0|siqitini|463|365
0|sirosheni|433|422
0|sirudlwini|454|363
0|sisele|488|362
0|sisuza|461|381
0|sitana|451|359
0|sitatwini|442|414
0|sitebe|431|400
0|sithaleni|444|369
0|sithana|437|377
0|sithangameni|449|371
0|sitishini|439|413
0|sitoleni|423|390
0|sitoromo|404|346
0|sitoza|427|394
0|sitshayelweni|469|389
0|sivivane|449|367
0|sixambust|460|405
0|sixhotyeni|463|363
0|sixonkxweni|454|407
0|sixotgeni|434|366
0|sixotyeni|405|407
0|sixuzulu|432|395
0|siyalweni|440|355
0|siyate|461|373
0|sizindini|476|368
0|sizini|433|414
0|skietfontein|370|398
0|skietlegte|332|397
0|skikplaas|348|406
0|skilderkrans|348|370
0|skisazana|393|350
0|skoemansdrif|384|372
0|skoenmakerskop|332|495
0|slaapkop|343|398
0|sleeohoek|360|397
0|smaldeel|349|371
0|smaldeel|354|477
0|smiling valley|377|370
0|smithfield|340|394
0|smithsriviere|370|402
0|smitsrust|360|359
0|snakefield|455|338
0|sneezewood|479|339
0|snymanskraal|378|383
0|soetfontein|373|370
0|somabadi|442|352
0|somerset east|334|440
0|somerton|434|376
0|sonkana|426|431
0|sonneblom|378|357
0|sonnig|332|383
0|sonop|265|467
0|sonskyn|368|397
0|sorgvliet|339|379
0|sotho|425|439
0|south african national tuberculosis settlement|449|393
0|south end|335|492
0|south sand bluff|491|383
0|southernwood|417|452
0|southeyville|401|402
0|southwell|346|376
0|souvereign|344|392
0|spandau|296|422
0|sparkling hills|423|446
0|spes bona|346|360
0|spes bona|483|375
0|spitskop|341|384
0|spitskop|342|458
0|spitskop|349|356
0|spitskop 2|349|394
0|spreeufontein|367|400
0|spring hill|451|416
0|spring vale|445|396
0|spring valley|331|380
0|spring valley|363|360
0|springfield|332|492
0|springfield|334|377
0|springfontein|334|376
0|springfontein|345|355
0|springs|423|430
0|springs|434|389
0|springvale|340|377
0|springvale|341|399
0|st francis bay|306|500
0|staatsplaas|392|398
0|station hill|381|476
0|steinau|394|375
0|sterkfontein|336|393
0|sterkfontein 1|365|398
0|sterkfontein 2|366|400
0|sterkspruit|398|350
0|sterkstroom|368|393
0|sterling park|364|403
0|stevnsrus|341|382
0|stewarton|356|365
0|steynsburg|342|382
0|steynsnek|379|377
0|steynsrust|376|364
0|steytlerville|289|466
0|stillerust|353|374
0|stinkord|442|363
0|stockdale|350|399
0|stockton|332|380
0|stockton|388|428
0|stokwes basin|403|395
0|stoneleigh|337|371
0|stoney croft|396|398
0|stoneycroft|361|362
0|stormberg|359|381
0|stormsrivier|272|492
0|stormsriviermond|273|494
0|strathfield|373|393
0|struandale|333|489
0|strydfontein 2|383|361
0|studtis|276|474
0|stutterheim|400|434
0|sugarbush|464|362
0|sulenkama|445|370
0|summer pride|366|357
0|summerstrand|336|493
0|sunduza|445|416
0|sundwane|423|389
0|sunland|335|473
0|sunlands|327|490
0|sunny ridge|371|395
0|sunnyridge|415|454
0|sunnyside|331|410
0|sunnyside|361|384
0|sunnyside|396|438
0|sunray|426|437
0|sunridge park|332|491
0|sunrise|409|456
0|sunrise on sea|422|449
0|sutcliffe vale|428|437
0|suurberg|335|377
0|suurfontein 2|354|383
0|swaelkrans|363|384
0|swakfontein 1|383|375
0|swane|480|368
0|swanepoelskraal|337|470
0|swani ridge|480|367
0|swartfontein 3|383|358
0|swartfontein 4|381|367
0|swartkop|381|364
0|swartkops|334|487
0|swartlaagte|402|347
0|swartwater|379|397
0|swazini|446|364
0|swazini|451|356
0|swazini|471|393
0|sweetlayini|410|401
0|swinburne|327|489
0|sydenham|334|490
0|synmanskraal|377|384
0|tabase|432|350
0|tabase|440|393
0|tabase|457|378
0|tabazini|413|400
0|tafalehashi|454|412
0|tafani|445|401
0|tafelberg|379|359
0|tafelkop|339|391
0|tafeni|396|404
0|tafeni|401|392
0|takazi|436|433
0|tala|455|404
0|talemofu|457|411
0|taleni|427|387
0|taleni|435|418
0|taleni|435|419
0|taleni|446|405
0|taleni|450|403
0|taleni|463|370
0|taleni|470|387
0|taleni|475|391
0|taleni school|435|416
0|tamara|392|450
0|tambekeni|433|397
0|tanga|420|419
0|tanga|490|381
0|tapoleng|397|351
0|tarkabrug|339|424
0|tarkastad|358|411
0|tatsi|404|410
0|taylerville|459|336
0|taynult|418|390
0|teba|371|441
0|teko springs|431|426
0|tekwini|470|397
0|telegap|438|407
0|telle falls|414|354
0|tembeni|477|372
0|tembukazi|465|385
0|temple vale|337|401
0|temple vale|345|398
0|templehorn|430|361
0|templeton|362|384
0|teneriffe|342|384
0|teneriffe|372|358
0|tenza|428|412
0|teresa|401|346
0|tereseng|441|338
0|teviot|335|398
0|thaba chitja|434|344
0|thaba koloi|388|353
0|thabakhubelu|430|356
0|thabana|433|344
0|thabaputsoa|436|357
0|thabeng|443|350
0|thafa lofefe|437|428
0|thala|426|431
0|thaleni|390|390
0|thaweni|445|346
0|the downs|374|391
0|the downs|388|430
0|the glen|341|374
0|the glen|378|390
0|the glen|413|388
0|the gums|447|342
0|the haven|372|453
0|the haven|453|421
0|the home|427|384
0|the meadows|333|392
0|the mill|386|402
0|the springs|328|481
0|the vlei|481|377
0|the willows|334|495
0|the willows|412|389
0|thebus waters|337|386
0|thembekeni|437|353
0|thembeni|435|351
0|thembeni|447|369
0|thokwano|435|356
0|thomas gamble|326|482
0|thomas river|394|429
0|thombo|470|395
0|thomson|440|411
0|thorn drift|427|424
0|thorn ridge|421|448
0|thorndale|379|440
0|thorneycroft|369|408
0|thornham|275|492
0|thornhill|318|489
0|thornlands|388|402
0|thornwood|331|408
0|thwa|453|362
0|thwalikhulu|455|409
0|tierhoek|372|366
0|tiger ridge|380|382
0|tigerhoek|479|342
0|tilwortb|360|368
0|timane|432|412
0|timani|430|412
0|tina|447|364
0|tina|474|382
0|tina bridge|452|373
0|tina falls|457|379
0|tinana|428|356
0|tinana|436|351
0|tintwa|448|375
0|tjoksville|296|420
0|tlokoeng|439|357
0|toboni skool|422|416
0|tobotshana|426|425
0|toekoms|356|369
0|toekoms|421|442
0|tokwana|432|356
0|toleni|453|368
0|toleni|457|372
0|tolfelberg|336|385
0|tolkop|343|364
0|tombo|471|394
0|tonti|472|364
0|toorkop|360|405
0|topiya|477|366
0|tora|425|407
0|towerhill|421|444
0|trennerys|436|437
0|triple streams|441|369
0|trumpeters|383|462
0|trust|406|388
0|try again|422|439
0|tsakana|401|405
0|tsalaaba|421|393
0|tsalaba|419|393
0|tsatsana|428|355
0|tsawana|490|362
0|tsembeyi|385|394
0|tsengiwe|408|393
0|tshabo|402|449
0|tshamazimba|390|393
0|tshandtshe|475|384
0|tshani|464|408
0|tshatseni|464|386
0|tshatshu|392|405
0|tshazibane|428|414
0|tshikitsha|440|366
0|tshisane|445|355
0|tshisane|447|354
0|tshoana|433|345
0|tsholora|448|416
0|tshukutshezi|408|388
0|tsitsa|438|373
0|tsitsa|451|379
0|tsitsa bridge|451|380
0|tsitsikamma|369|420
0|tsitsong|450|338
0|tsoelike|429|355
0|tsojana|412|408
0|tsolo|447|382
0|tsolobeng|437|355
0|tsolokazi|391|406
0|tsomo|414|412
0|tsweleni|476|380
0|tubeni|447|413
0|tugela|384|356
0|tugela|392|355
0|tukela|452|396
0|tuku|395|462
0|tungwana|449|409
0|tungwane|450|411
0|tunxe|442|395
0|tunzini|441|414
0|turveys post|369|406
0|tutura|429|427
0|tuwa|398|462
0|twane|432|394
0|twazi|477|373
0|twee riviere|273|486
0|tweedam|380|363
0|tweefontein|363|380
0|tweekoppies|342|363
0|tweerivieren 2|350|391
0|two streams|295|492
0|tyara|456|389
0|tyata|397|455
0|tyelebane|435|402
0|tyeni|438|393
0|tyeni|441|365
0|tyinindini|405|352
0|tyira|448|376
0|tyira|449|375
0|tyityaba|423|434
0|tyityane|472|392
0|tyiw|445|418
0|tylden|387|416
0|tyolo|448|409
0|tyolweni|438|398
0|tyumbu|449|396
0|tyusha|396|442
0|tyutyuza|382|443
0|ugie|429|378
0|uitkeer|337|442
0|uitkomst|300|441
0|uitkyk|336|407
0|uitkyk|373|400
0|uitkyk 2|365|362
0|uitkyk 4|348|360
0|uitryk|366|388
0|uitsig|338|374
0|uitsig|376|363
0|uluxa|438|366
0|umgomanzi|423|423
0|umgwali reserve|405|429
0|umnga flats|434|388
0|umngazana|470|398
0|umngazi mouth|473|397
0|umsigazi school|429|429
0|umtata mouth|463|409
0|umtati|390|449
0|umtwakazi|371|427
0|umzantsi|412|407
0|umzimkulu|490|339
0|uniedal|383|365
0|union|426|386
0|uniondale|468|371
0|upper agnes|387|397
0|upper bisi|482|341
0|upper bolotwa|429|406
0|upper cala|405|392
0|upper ciko|440|421
0|upper clifton|353|424
0|upper didimana|369|417
0|upper gretna|371|390
0|upper gwadu|443|419
0|upper lonely|337|401
0|upper mcambalala|403|406
0|upper mjika|442|385
0|upper mjika|444|388
0|upper mkata|470|381
0|upper mnyolo|431|388
0|upper ndonga|396|397
0|upper ndwana|403|392
0|upper ngqwara|447|400
0|upper nywara|432|409
0|upper rabula|392|440
0|upper roza|453|378
0|upper sinxago|442|376
0|upper tabase|439|395
0|upper tabase|442|393
0|upper telle|411|353
0|upper tsitsana|431|363
0|upper tsojana|408|407
0|upper xongora|439|398
0|uvongo|370|386
0|vaalbank|360|360
0|vaalblok|318|435
0|vaaldrift|333|394
0|vaalpoort|347|362
0|vaku|435|438
0|valdai hills|356|384
0|vale end|352|399
0|valelos rest|397|400
0|valley view|469|384
0|valray|450|411
0|van de merwes fontein 2|382|380
0|van der kemp|424|444
0|van riebeekhoogte|327|483
0|van stadensriviermond|321|492
0|van vuurenshoek 2|347|400
0|van zyls kraal|377|382
0|veelsgeluk|378|379
0|veeplaas|333|487
0|veepos|346|381
0|vegkoppies|358|383
0|velebi|435|428
0|venter fontein|364|353
0|ventersdam|376|381
0|ventershoop|347|367
0|ventersrus|381|379
0|ventersrust|399|389
0|venterstad|341|361
0|venus|371|366
0|verdien|374|392
0|verdun|368|359
0|vereeniging|356|392
0|vermaakfontein|360|358
0|vermont|354|358
0|vernons post|455|396
0|verstersfontein|336|372
0|villiera|369|376
0|villiersrust|384|373
0|vincent|417|451
0|vinitsh|464|402
0|visrivier|328|407
0|vista|422|444
0|vleiland|366|403
0|voelfontein|343|366
0|volstruisleegte|257|455
0|vondeling|245|452
0|voorspoed|343|384
0|vosloosrust|367|400
0|voyizane|400|352
0|vrede|338|393
0|vrede|342|386
0|vrede|357|406
0|vrede|364|390
0|vrederus|337|404
0|vredevlei|362|385
0|vreeniging|344|392
0|vrolikskop|339|401
0|vrolykskraal 1|352|391
0|vryheid|375|392
0|vuso|428|434
0|waaiheuvel|359|474
0|walaza|397|346
0|walaza|398|346
0|walkersvale|358|435
0|walmer|334|492
0|walmer heights|332|493
0|walsingham|381|389
0|waltersfontein|334|398
0|wapadspoort|253|464
0|waqu|434|395
0|wartburg reserve|399|429
0|wasbank|350|361
0|waterdale|429|422
0|waterford|313|455
0|waterkloof|350|398
0|waterlea|332|392
0|waterside|356|372
0|waterval|343|379
0|waterval 1|370|359
0|watervlei|368|370
0|wattle grove|457|414
0|wavecrest|439|435
0|wavecrest|310|494
0|waverley|364|408
0|webster|335|459
0|weigmoed|350|358
0|welgerus|277|462
0|welgesien|367|381
0|welkom|336|384
0|wellington|364|365
0|wellshot|434|417
0|weltevrede|353|357
0|weltevrede|363|374
0|weltevrede|367|394
0|weltevrede|378|374
0|weltevreden|349|402
0|weltevreden|361|382
0|weltevreden|434|342
0|welverdien|337|403
0|welverdiend|377|409
0|werda 2|375|363
0|wesley|397|465
0|west bank|380|476
0|west bank|417|453
0|west burn|333|411
0|west end|331|488
0|west hill|366|464
0|westering|331|490
0|weston|308|492
0|westview heights|380|477
0|westville|330|486
0|weza|438|421
0|wheatlands|311|478
0|whilton valley|375|362
0|white house|335|383
0|whitmore|431|394
0|whittlesea|378|418
0|wicksdale|457|384
0|wildebeestekuil noord|341|405
0|wildehondefontein|343|407
0|wildene|425|437
0|wilgerboom|342|381
0|wilgerboschdam 1|347|402
0|wilgerbosdam|349|401
0|willow park|382|390
0|willow park|414|454
0|willow spring|423|429
0|willowdale|386|389
0|willowmore|258|464
0|willownook|372|383
0|willowvale|439|422
0|willowvale|378|358
0|wilo|455|406
0|windbreak|405|457
0|windsor|370|450
0|windvogel|332|489
0|windy ridge|334|401
0|winterborn|369|386
0|wintersrust|352|388
0|winterstrand|413|456
0|witbank 1|379|374
0|witbank 2|379|375
0|witelsbos|281|493
0|witfontein|371|376
0|witkleibos|293|496
0|witkoppies|381|363
0|wofisi|479|371
0|wolf river|386|439
0|woltemade|366|398
0|wolwefontein|306|464
0|wolwefontein|372|379
0|wolwehoek|352|385
0|wolwekloof|348|385
0|wolweplaat|355|373
0|wonderboom|385|355
0|woodcliffs|427|370
0|woodlands|283|493
0|woodlands|364|368
0|woodlands|386|462
0|woodlands 1|345|384
0|worthing|396|459
0|xabane|445|386
0|xama|446|412
0|xamini|404|459
0|xamnyiba|468|369
0|xanxo|456|414
0|xaxazana|439|352
0|xengxe|390|448
0|xhokonxa|451|365
0|xibeni|444|411
0|xilinxa|420|414
0|xobojiyne|439|414
0|xokonxa|428|390
0|xokozweni|476|376
0|xolobeni|495|376
0|xolora|398|400
0|xongora|435|397
0|xonxa|388|404
0|xonxa|390|403
0|xonyeni|442|421
0|xonyeni|461|408
0|xopo|464|376
0|xopozo|473|370
0|xora|444|409
0|xora|448|411
0|xora mouth|456|417
0|xorana|448|408
0|xuka|425|398
0|xuka|431|399
0|xuka drift|429|398
0|xukula|462|370
0|xukwane|390|447
0|xwili|438|400
0|xwili|440|400
0|yantolas|383|436
0|yardley chase|373|394
0|yarrow|362|469
0|zaaifontein|347|374
0|zabasa|429|388
0|zadungahi|415|394
0|zadungeni|417|392
0|zadungeni|472|372
0|zalara|391|452
0|zalis|383|442
0|zanci|451|404
0|zandfontein|356|385
0|zangotsho|490|376
0|zangqokwe|369|414
0|zangwa|422|428
0|zanyokwe|388|442
0|zazulwana|426|422
0|zhikova|402|461
0|zibis|384|441
0|zibukweni|482|369
0|zibula|406|429
0|zidindi|457|410
0|zidulini|453|366
0|zigadini|422|421
0|zigodlo|387|451
0|zigudu|402|418
0|zihlahleni|390|446
0|zilandana|450|374
0|zilangwe|482|359
0|zimbane|440|359
0|zimbane|446|397
0|zimbileni|439|369
0|zimbungu|464|389
0|zimpawaneni|461|356
0|zimpofu|444|354
0|zincuka|441|354
0|zincukutwini|460|405
0|zinduneni|463|398
0|zingadini|408|403
0|zingcuka|445|381
0|zingcuka|454|369
0|zingonyameni|440|354
0|zingqutu|381|400
0|zingqutu|403|400
0|zingqwene|398|399
0|zingxala|431|430
0|zinkawu|458|410
0|zinkumbini|457|388
0|zintlawini|435|386
0|zintukwini|437|394
0|zinyosini|461|374
0|ziqalabeni|449|350
0|ziqangweni|474|396
0|ziqhorana|444|422
0|zisovini|384|394
0|zitapile|451|352
0|zitatele|452|393
0|zitenji|444|427
0|zitenjini|451|406
0|zitenjini|455|411
0|zithulele|458|413
0|ziwundwane|426|410
0|zixekeni|449|408
0|zizityaneni|483|365
0|zulumema|372|421
0|zwelidumile|442|423
0|zwelitsha|400|449
0|zwide|333|487
0|zwide 4|332|487
1|42nd hill|459|256
1|aanhou|384|351
1|aberfeldy|451|256
1|abramskraal|378|293
1|aden|369|319
1|afrikaskop|446|255
1|aldam|390|258
1|alexandersfontein hotel|305|280
1|alfa|334|311
1|alida|395|306
1|allandale|389|281
1|allanridge|372|236
1|alton|338|294
1|alton|340|285
1|anglo alpha|385|246
1|annex|361|313
1|annex|384|342
1|anniesdale|386|322
1|antwerpen|383|336
1|aqua|335|307
1|arbeid adelt|451|266
1|arbeidsloon|347|300
1|arcadia|466|218
1|archbell|379|289
1|arlington|415|248
1|assvoelkop|366|345
1|austins post|341|308
1|austins post|341|309
1|austins post|341|313
1|avalon|384|334
1|avondkraal|356|322
1|avondrust|334|299
1|avondrust|365|343
1|baakfontein|361|314
1|babel|381|333
1|bach rust|345|305
1|badsfontein 1|357|349
1|badsfontein 2|368|355
1|bains vlei|353|290
1|bakbank|334|319
1|bakenkop|345|323
1|bakensvlei|338|302
1|balaclava|383|303
1|balaclava|384|304
1|balkfontein|366|221
1|bamokgoko|331|251
1|bankfontein|351|314
1|bankfontein|371|320
1|bankkraal|377|333
1|bannocks|450|268
1|barry estate|447|257
1|batho|357|293
1|bayswater|357|291
1|bedelia|374|246
1|bedelia west|373|245
1|beginsel|347|301
1|belgie|364|345
1|bellvue|373|320
1|belmont|447|224
1|belmont 1|384|330
1|belmont 2|373|349
1|bergplaats|337|322
1|bergsig|461|258
1|berlin|367|289
1|berlyn|369|329
1|bermuda|375|335
1|bernardus|380|335
1|bertha shaft village|418|195
1|beste geluk|362|304
1|bestersdam|381|310
1|bethany|347|312
1|bethel 2|359|346
1|bethesda|376|305
1|bethlehem|431|256
1|bethulie|348|349
1|betjeskraal|372|355
1|biesiedal|384|314
1|biesiefontein|366|317
1|biesiesvlei|363|334
1|biskop|376|289
1|blanco|372|329
1|blesbokfontein 2|340|310
1|bloemanda|356|296
1|bloemendat|376|342
1|bloemfontein|356|293
1|bloemfontein nu|354|292
1|bloemhoek|371|338
1|bloemspruit|359|293
1|bloomplaas|364|335
1|bloubank|343|312
1|bloubank|369|313
1|blouboskop|365|309
1|bloubospan 1|339|292
1|bloudrif|374|251
1|bloukop|343|300
1|bluegumspoon|354|324
1|bluff point|388|288
1|blydskap|336|300
1|blydskap|355|301
1|blydskap|378|299
1|bochabela|357|294
1|bochebela|357|293
1|boereplaas|332|294
1|boesaksfontain|353|315
1|boesmanskop|334|297
1|boesmanskop|381|304
1|boesmanskop|389|330
1|bohlokong|432|254
1|bolandsrus|369|328
1|bolata|449|270
1|bonnievale|369|339
1|bonolo|376|296
1|boomerang|342|288
1|boomplaas|359|318
1|borakanelo|382|302
1|boshof|321|269
1|boskop|356|308
1|bosplaat|346|304
1|bospoort 1|369|342
1|bospoort 2|367|341
1|bosrand|348|292
1|bosrand|370|343
1|bossieskraal|374|352
1|boston|381|288
1|bothaskop|362|350
1|bothaskop|377|348
1|bothasrus|369|315
1|bothaville|371|221
1|botshabelo|375|299
1|botshabelo|376|293
1|botshabelo|415|199
1|botshabelo c|374|298
1|botshabelo g|374|297
1|botshabelo h|374|296
1|botshabelo j|373|297
1|botshabelo t|374|299
1|botshabelo u|373|298
1|botshabelo w|373|298
1|bottelfontein|362|310
1|brabant 2|350|291
1|brackenhurst|360|251
1|brakdam|342|299
1|brakfontein|353|320
1|brakfontein|378|319
1|brakgrond|378|343
1|braklaagte|364|292
1|braklaagte|380|353
1|brakvlei|361|335
1|brandewynsgat|361|348
1|brandis|450|272
1|brandkop|383|304
1|brandwag|356|292
1|brandwater|424|276
1|bremiker|383|331
1|brindisi|425|276
1|bronville|378|246
1|buffelsvlei|434|229
1|bullberg|355|311
1|bultfontein|354|258
1|bultfontein|336|308
1|bultfontein|344|316
1|bultfontein|379|340
1|bultfontein 2|373|347
1|bultfontein number one|377|294
1|bultfontein number three|378|295
1|bultfontein number two|378|294
1|caledon|355|337
1|caledon|370|341
1|caledon downs|382|322
1|caledonia|380|323
1|cambellton|361|291
1|carolina|438|220
1|cecilia|364|303
1|ceciliasrust|353|289
1|cerillio|357|290
1|champagne|401|287
1|charleron|334|321
1|charlespost|365|347
1|charlesville|328|320
1|chris hani|358|295
1|chubane|380|290
1|claradene|344|296
1|clarens|435|268
1|clifton|354|308
1|clifton|385|308
1|clifton|413|198
1|clydesdale|417|203
1|coalbrook|416|199
1|coalbrook collieries|417|201
1|collingham|375|314
1|colombo|368|322
1|concordia 2|338|295
1|connaught|390|305
1|conserva|349|296
1|constantia|368|312
1|contest|375|302
1|copenhagen|376|331
1|cornelia|451|215
1|cornelia|350|288
1|cornflats|387|289
1|cronjesrust|383|335
1|cyferfontein|339|312
1|cyferfontein|343|318
1|cyferfontein|352|323
1|cyferfontein|352|337
1|cyferfontein|354|316
1|cyferfontein|365|312
1|cyferkuil|346|299
1|cypress grove|361|327
1|cypress grove|373|323
1|dagbreek|347|323
1|dagbreek|375|245
1|dahlia|333|288
1|dakpoort|381|299
1|damfontein|361|305
1|damfontein|396|297
1|dampoort|334|321
1|dan pienaar|356|291
1|dankbaar|369|352
1|dankbaar|376|299
1|dankbaar|439|246
1|daspoort|378|314
1|de brug|342|294
1|de draai|364|338
1|de hague|372|332
1|de hoek|383|312
1|de hoop|362|308
1|de put wes|340|313
1|de ron|362|338
1|de rust|334|291
1|de rust|414|196
1|de schans|369|318
1|de schans|372|324
1|de werf|315|289
1|dealesville|340|274
1|deeigenoot|336|302
1|deelfontein|359|340
1|deelfontein|365|312
1|deelkraal|360|323
1|deelkraal|367|305
1|deelpan|332|291
1|deelsdam|363|308
1|deelvlei|341|315
1|delemont|337|321
1|deliahsfontein|365|340
1|deneysville|424|201
1|derots|438|269
1|devlei|365|341
1|dewetsdorp|372|311
1|die ark|437|269
1|die hoogte|377|326
1|die vlatke|346|291
1|diefontein|360|314
1|diepfontein|386|303
1|diepkloof|376|333
1|dikgang|381|306
1|ditshehlong|372|221
1|donkerhoek|363|324
1|doornaar|350|295
1|doornhoek|337|297
1|doornpan|337|294
1|doornplaaf|331|291
1|draaikloof|371|351
1|driefontein|341|308
1|driefontein|407|275
1|driefontein 2|372|350
1|driehoek|342|298
1|driehoek|380|310
1|driekuil|391|292
1|drieloek|350|289
1|dronkfontein|368|353
1|droogebult|462|237
1|droogfontein|364|316
1|droogfontein|378|321
1|drukop|360|319
1|drupfontein|355|325
1|du toitskraal|350|323
1|du toitsrus|337|306
1|duike|365|333
1|dysselsrust|352|296
1|eben|346|296
1|eben|365|352
1|ebenaeser|339|353
1|ebenhaezer|431|262
1|edenburg|346|318
1|edenville|409|228
1|eensaam|356|306
1|eensaamkraal|365|326
1|eenzaamheid|446|249
1|eeram|458|251
1|egypt|383|294
1|elandsberg|383|334
1|elandshoek|362|329
1|elderslea|384|319
1|eldoraigne|425|281
1|elim|358|342
1|elim|361|353
1|elim|380|338
1|ellasrus|389|299
1|ellerslie suid|357|311
1|emmarentia|367|350
1|endon|354|290
1|endor|350|326
1|endwey|357|334
1|erasmus|366|325
1|erfdeel|357|322
1|erfdeel|365|301
1|erfenis|360|317
1|erfhoek|360|336
1|erfurt|356|309
1|erica|352|297
1|erickswill|327|258
1|erideel|344|324
1|eureka|380|302
1|eureka|383|315
1|eureka|431|257
1|evas post|389|305
1|excelsior|387|285
1|excelsior|344|259
1|excelsior|350|327
1|excelsior|376|336
1|excelsior|383|350
1|excelsior|390|325
1|fairhead|392|307
1|faraos fontein|383|313
1|fauna|355|294
1|fauresmith|324|318
1|felicia|379|334
1|feloana|375|292
1|ferreira|355|296
1|fichardtpark|355|293
1|ficksburg|416|282
1|flamingo park|375|244
1|flora|396|279
1|florida|354|326
1|florisbad|351|278
1|folies bergere|355|289
1|fonteintjie|344|324
1|fort kelly|384|299
1|fouriesburg|428|272
1|fouriespruitpoort|363|315
1|fraaiuitzicht|427|250
1|frankfort|438|217
1|frankfort|373|310
1|franshoek|338|291
1|franshoek|358|328
1|franskraal|373|316
1|franskraal noord|366|335
1|galilea|380|340
1|gardenia park|355|293
1|gariep dam|330|353
1|gedenk|399|304
1|geluk|375|320
1|geluk|378|312
1|geluk|446|218
1|geluksdam|347|301
1|geluksfontein|335|308
1|gelukwaarts|382|329
1|generaal de wet|356|293
1|gladdegrond|371|354
1|gladstone|379|303
1|glaisnock verona|336|301
1|glen avon|386|287
1|glen isla|387|326
1|glen mokopo|388|307
1|glen reenen|443|267
1|glengary|371|311
1|glenhee|383|317
1|gleniffer|331|316
1|goed en mooi|359|331
1|goedchoop|334|310
1|goede hoop|439|237
1|goede hoop 1|372|338
1|goede hoop 2|373|349
1|goede hoop 3|359|330
1|goede trouw|372|352
1|goedehoop 2|334|310
1|goedehoop 4|343|312
1|goedemoed|363|352
1|goedgedacht|341|288
1|goedgedacht|442|247
1|goedgegund|379|352
1|goewerneurskloof|381|338
1|golden valley|366|331
1|goode hoop 1|378|332
1|grasslands|359|294
1|greys|450|272
1|groenfontein|360|332
1|groenfontein|366|343
1|groenfontein|378|354
1|groenpoort|373|346
1|groenvlakte|352|330
1|groot highlands|368|322
1|groot suurfontein|342|342
1|grootdam|380|318
1|grootdam|382|303
1|grootfontein|359|314
1|grootfontein|364|349
1|grootgeluk|348|306
1|groothoek|380|299
1|grootverlang|361|312
1|grootvlei|374|342
1|grootwater|360|314
1|gruisplaats|462|216
1|grysdal|378|334
1|guinesses|384|336
1|gwentham|356|288
1|ha mathata|416|283
1|ha rankopane|450|269
1|hagesdam|341|302
1|hamilton|372|344
1|hanakoe|384|306
1|hani park|378|246
1|harantsatsa|382|294
1|harmonie|352|302
1|harmonie|408|228
1|harrismith|461|258
1|hartbeesfontein|354|335
1|hartebeesfontein|363|337
1|hayfield|382|292
1|hebron|347|288
1|heelfontein|368|310
1|heelgoed|395|333
1|heeltevrede|355|288
1|heidedal|357|294
1|heilbron|419|217
1|helderhoek|357|316
1|helderpoort|367|299
1|helleton|381|336
1|hennenman|385|246
1|henningsdale|384|343
1|hermanus|361|339
1|hermitage|381|355
1|hertzogville|331|252
1|hessiesdeel|361|315
1|heuningspruit|399|224
1|hibernia|409|270
1|highlands|349|290
1|highlands|355|290
1|hillandale|398|301
1|hlohlolwane|405|284
1|hlohlolwane|404|284
1|hobhouse|390|309
1|hoekfontein|383|348
1|holfontein|386|302
1|holmdene|353|308
1|holmesdale|350|290
1|holmesdale|383|334
1|holstein|375|332
1|homeward|380|301
1|hoogstede|369|336
1|hoogte|362|344
1|hoopstad|345|240
1|hope|362|318
1|hope valley|354|296
1|houtberg|378|339
1|houtnek|377|289
1|hueningkrans|362|347
1|hugenoot|378|352
1|huntley|355|296
1|ikgomotseng|352|277
1|illawarra|381|346
1|inhoek|435|246
1|inkruipsfontein|367|344
1|iona|341|348
1|isabel|351|292
1|itumeleng|329|319
1|jaagbaan|371|317
1|jacobs erf|435|217
1|jacobsdal|304|293
1|jagersfontein|328|319
1|jakhalsgezang|366|321
1|jakkalsfontein|335|317
1|jakkalsfontein|369|326
1|jonasfontein|355|318
1|joubert|354|298
1|juistzoo|373|318
1|juistzoo|393|304
1|julies post|352|325
1|juta|372|339
1|kaalhoek|363|311
1|kafferrivier|351|305
1|kafferrivier|366|311
1|kaffershop|331|289
1|kafferskop|377|316
1|kafferspoort|366|320
1|kafferstad|456|247
1|kagisanong|357|296
1|kalkbult|358|300
1|kalkfontein|373|318
1|kalkfontein|456|232
1|kalkoenkrans|351|341
1|kalkoenkrans|356|329
1|kalwerspruit|450|220
1|kalwevlei|466|220
1|kameelpan|311|281
1|kapokfontein|363|322
1|karreckloof|362|347
1|karreehoek|376|316
1|kassel|365|310
1|katfontein|351|336
1|kayalami|352|289
1|kebonoe|382|307
1|kellys view|352|294
1|kestell|446|259
1|kgalala|378|285
1|kgalala|378|286
1|kildare|380|288
1|kitty|378|252
1|klaarwater|336|307
1|klaarwater|384|351
1|klein|336|310
1|klein lowridge|394|300
1|kleindam|377|336
1|kleinfontein|368|302
1|kleinfontein|375|351
1|kleinheek|374|309
1|kleinpaarl|435|258
1|kleinplaas|335|305
1|kleinplaas|343|325
1|kleinsevenfontein|363|333
1|kleinstradt|352|297
1|klipdam|381|353
1|klipdrif|335|319
1|klipdrift|383|335
1|klipfontein|371|350
1|klipfontein|384|309
1|klipfontein|384|350
1|klipfontein|429|225
1|kliphuis|364|323
1|klipkuil|367|346
1|klipplaatdrif|343|328
1|klopperspruit|359|337
1|knoffelspruit|383|350
1|knoppiesfontein|333|312
1|koetsrus|327|276
1|koffiefontein|313|304
1|kolbe|355|297
1|kommandant|433|257
1|kommandodrif|357|225
1|kommetjesfontein|335|336
1|kommissiedrif|376|300
1|kommissiepoort|395|301
1|koornland|407|288
1|koppie|369|306
1|koppie alleen|344|310
1|koppie alleen|365|307
1|koppies|405|215
1|koppies nedersetting|406|216
1|koppieskraal|340|308
1|koppieskraal|344|326
1|koppieskraal|376|304
1|kornetspruit|395|340
1|korthoek|344|327
1|koudekraal|355|323
1|kraaifontein|337|332
1|kraalfontein|350|343
1|kragbron|416|202
1|kransfontein|441|252
1|kranskloof|376|338
1|kranskop|381|352
1|krapfontein|353|306
1|kratzenstein|465|255
1|kromdraai|367|296
1|kromhof|474|244
1|kromkuilplaas|332|278
1|krompan|432|208
1|kromspruit|363|298
1|kromspruit|370|305
1|kroonspruit|359|315
1|kroonstad|393|232
1|kroonstad central|392|233
1|krugersdeel|364|344
1|krugersrus|332|297
1|krugersvlei|360|335
1|kruidfontein|379|354
1|kruispad|447|244
1|kuruman|384|327
1|kut el mara|367|329
1|kutloanong|375|240
1|kutlwanong|375|240
1|kwaggafontein|354|293
1|kwakwatsi|405|215
1|kwartfontein|373|337
1|kwestiefontein|349|298
1|la rochelle|374|328
1|ladybrand|401|296
1|langenhoven park|354|291
1|langhoek|469|230
1|langkuil|340|328
1|langlaagte|349|338
1|langlaagte|353|324
1|langrand|336|304
1|langrand|393|290
1|langverwag|369|329
1|lasfontein|346|320
1|leeufontein|381|292
1|leeufontein|381|317
1|leeurivier|392|298
1|leeuspruit|379|342
1|leeuvlei|344|288
1|leeuwkop|312|275
1|leeuwpoort|356|321
1|lekabi|413|206
1|lemoen hoek|347|302
1|lemoenfontein|361|352
1|lemoenfontein|362|345
1|lemoenfontein|363|318
1|lemoenfontein|370|354
1|lemoenkloof|357|318
1|lente|338|301
1|lentevlei|356|297
1|leratswana|415|247
1|letselaskraal|432|269
1|letshalemaduke|451|269
1|libani|340|300
1|liliefontein|347|309
1|lilydale|347|329
1|linana|388|289
1|lincelles|389|330
1|linden|350|295
1|lindley|417|242
1|lockshoek|350|294
1|loeuwfontein|366|319
1|lonalis|341|294
1|longlead|380|329
1|lourensa|363|343
1|lovedale|363|300
1|lovedale|387|297
1|lowlands|352|299
1|lucernvlei|369|316
1|luckhoff|305|318
1|lusaka|376|294
1|lushof|356|303
1|lusthof|368|307
1|lynchfield|361|294
1|lyons rose|337|298
1|mackenzie|437|250
1|mafane|378|298
1|maghaleen|399|335
1|maidstone|383|329
1|maidwell|374|319
1|majankeng|383|210
1|makeleketla|384|268
1|makkateesfontein|380|348
1|malans post|424|248
1|malebogo|330|251
1|malfa|396|303
1|malvern|377|306
1|mamafubedu|425|233
1|mamre|355|307
1|mandela view|362|293
1|manilla|370|331
1|manitoba|372|352
1|mantsubise|447|270
1|manyatseng|400|295
1|marcelapoort|378|355
1|marianna|350|288
1|mariasdal|385|291
1|marico|373|290
1|markgraaf|334|294
1|marl bank river|412|197
1|maronan|352|298
1|marquard|400|274
1|marseilles|394|294
1|maselspoort|363|289
1|mathunyeng|382|294
1|matsiliso|450|270
1|matwabeng|407|260
1|mbhele namahali|450|270
1|meadhurst|351|290
1|meadows|346|321
1|meadowvale|352|297
1|mearsgeluk|358|301
1|melrose|380|308
1|memel|477|233
1|mentzburg|376|327
1|meoheleng|416|283
1|meriba|344|304
1|merino|353|316
1|merino|376|291
1|merino|383|350
1|meulplaas|398|298
1|meulrivier|456|249
1|meyers halt|382|355
1|meyerskraal|371|342
1|michville|298|296
1|middelbult|381|309
1|middelbult|422|199
1|middelburg|377|317
1|middeldeel|349|299
1|middeldeel|379|290
1|middelfontein|358|321
1|middelkroon|362|323
1|middelplaas|382|308
1|middelpoort|366|301
1|middelpunt|390|310
1|middelstuk|371|353
1|middelvlei|384|340
1|middelwater|344|328
1|middelwater 1|364|333
1|middelwater 2|371|342
1|middendeel|342|303
1|middleburg|371|331
1|midway|360|292
1|milton|383|290
1|mimosa flars|348|292
1|misgunsfontein|356|312
1|misgunst|363|230
1|misgunst|371|346
1|mispa|367|319
1|mmamhabane|389|250
1|modderpoort|401|292
1|modutung|377|287
1|moedhou|364|349
1|moerbeidal|365|351
1|mokoto|378|292
1|mokwallo|398|206
1|mokwena|379|296
1|molala|374|290
1|montagu|363|335
1|montgomery|355|343
1|montrose|378|309
1|mooibult|444|209
1|mooidraai|462|212
1|mooifontein|343|315
1|mooifontein|477|242
1|mooihoek|333|297
1|mooihoek|359|335
1|mooihoek|370|346
1|mooihoek|382|327
1|mooiplaas|357|318
1|mooiplaas|376|336
1|mooiplaas|400|302
1|mooivlakte|345|295
1|mooivlakte|352|288
1|mooiwater|388|291
1|mooiwater|443|214
1|morago|379|287
1|morago|379|288
1|morelig|431|256
1|moreson|337|292
1|moreson|370|289
1|moreson|371|333
1|moreson|449|238
1|morester|333|289
1|morester|343|336
1|morgenzon|363|320
1|morgenzon|372|314
1|morokashoek|379|300
1|moroto|384|292
1|morovane|377|310
1|motlala|380|296
1|motlatla|380|296
1|mtwabeng|407|260
1|murphys rust|470|259
1|naaupoort|387|304
1|nalisview|356|298
1|namahadi|450|270
1|namahali|450|269
1|naudeville|375|247
1|neethlingshalte|335|283
1|negefontein|394|303
1|neoitgedacht|358|299
1|newlands|390|296
1|newlands|398|299
1|niekerksvlei|364|307
1|niewejaarspruit|376|355
1|nogas post|377|302
1|noodhulpsdam|334|303
1|nooitgedacht|344|304
1|nooitgedacht|351|318
1|nooitgedacht|360|328
1|nooitgedacht|366|313
1|nooitgedacht|374|329
1|nooitgedacht|374|345
1|nooitgedacht|384|352
1|noordhoek|357|291
1|nooritgedacht|346|297
1|nortjesnek|341|313
1|norway|376|338
1|nottingham|344|297
1|novo|377|345
1|novo|379|319
1|ntshieng|383|294
1|nuwevlei|383|338
1|nyakallong|372|237
1|odendaalsrus|373|241
1|olga|356|301
1|olievenhout bank|382|324
1|olievenkop|346|308
1|olievenkoppies|350|301
1|olivewoodpark|381|328
1|olyvenfontein|363|340
1|olyvenkoppiespan|333|290
1|ommerin|333|316
1|ongegund|379|337
1|ongeluksfontein|360|352
1|ongelukskop|354|319
1|onse rust|355|299
1|onverdiend|428|238
1|oorlogspoort|365|314
1|oorskot|350|313
1|oosdeel|341|304
1|oostenryk|374|322
1|oosterbeek|471|246
1|orange river|387|351
1|orangia|378|203
1|oranje|334|289
1|oranjekrag|330|353
1|oranjeville|428|205
1|oranjezicht|352|291
1|oudersgift|369|352
1|oudersorg|383|347
1|oudestrypoort|341|350
1|oufontein|445|225
1|overschot|363|341
1|overskat|350|312
1|paalland|363|333
1|paardedam|346|323
1|paardekop|357|319
1|paardekraal|378|322
1|paardekuil|364|299
1|paardelaagte|363|353
1|paardeplass|337|349
1|palmietfontein|339|297
1|palmietfontein|342|308
1|palmietfontein|350|326
1|palmyra|392|306
1|pamona|401|202
1|pantydefaid|353|289
1|papfontein|373|302
1|paradys|379|292
1|park west|355|292
1|parys|401|201
1|paul roux|419|259
1|perdefontein|367|305
1|perdekraal|365|304
1|petrusburg|327|292
1|petruspan|343|288
1|phahameng|357|294
1|philippolis|322|340
1|phiritona|420|216
1|phomolong|387|247
1|phuthaditjhaba|450|268
1|pieterskop|368|350
1|plaaitjiesfontein|368|300
1|platrand|371|294
1|poklenberg|376|299
1|poortje|373|356
1|poortjie|358|329
1|poortjie|365|306
1|poortjie|380|331
1|poortjiesfontein|349|314
1|potsane|376|293
1|praalhoek|346|300
1|prairie|395|296
1|putdam|347|289
1|rademansval|325|283
1|rakhoi|384|290
1|rangershoek|399|290
1|rapulane|382|307
1|rapulane|383|307
1|ratabane|377|291
1|ratlau|378|296
1|raveloe|384|335
1|ravensworth 1|374|356
1|red hill|376|309
1|reddersburg|355|314
1|reitfontein 1|382|337
1|reitfontein 2|361|351
1|reitput|360|330
1|reitz|436|238
1|reitzpark|376|245
1|reliance|389|299
1|retiefsdal|333|292
1|retreat|379|357
1|revonne|348|289
1|rheboksfontein|398|295
1|riebeeckstad|378|243
1|rietfontein|351|321
1|rietfontein|358|304
1|rietfontein|382|305
1|rietfontein|382|307
1|rietfontein|424|210
1|rietfontein 1|384|348
1|rietfontein 5|374|351
1|rietfontein 6|359|346
1|riethork|381|340
1|rietkuil|365|315
1|rietpoort|374|307
1|rietrivier|301|292
1|rietspruit|395|264
1|rifle|377|344
1|ringaroma|362|340
1|riversdale|387|305
1|riversford|353|304
1|riviera|349|306
1|riviera settlement|428|208
1|roadside|451|227
1|roberts rust|365|345
1|robertsrus|379|309
1|rocklands|357|295
1|rohallion|385|315
1|rondebult|362|312
1|roodebloem|453|268
1|roodebult|363|347
1|roodekop|376|296
1|roodepoort|344|312
1|roodepoort|370|309
1|roodepoort|426|212
1|roodepoort nedersetting|403|214
1|rooderand|396|201
1|rooderant|353|328
1|roodia|415|196
1|rooidam|342|321
1|rooidam|353|290
1|rooidam|377|335
1|rooifontein|380|295
1|rooikop|379|342
1|rooikopfontein|382|348
1|rooikraal|357|308
1|rooikuil|368|344
1|rooipoort|355|327
1|rooirantjies|346|325
1|rooirantjies|346|344
1|roorirantjies|343|324
1|rootbult|394|303
1|rose valley|383|294
1|rosemaryn|361|327
1|rosendal|418|267
1|rosendal|359|303
1|rouw|457|226
1|rouxville|379|346
1|runnymeade|390|328
1|rus my siel|381|313
1|ruspiaas|346|341
1|rusplaas|351|311
1|rusplaas|381|292
1|rusplass|384|340
1|rust en vrede|370|346
1|rustfontein|365|322
1|rustig|364|290
1|saaihoek|380|320
1|saaiplass|377|337
1|saamwerk|357|310
1|saaron|372|326
1|sabella|382|316
1|salmonslaa|371|288
1|samekoms|343|304
1|samenkoms|388|288
1|samesuiping|341|306
1|sanddrif|367|355
1|sandersville|419|216
1|sandspruit|394|288
1|sannaspos|368|294
1|sans souci|343|297
1|sans souci|353|290
1|sasolburg|414|198
1|scarsdale|383|331
1|schoongezicht|347|300
1|schoonspruit|454|209
1|schoonvlakte|341|301
1|schoonzicht|356|296
1|schrynders post|385|311
1|sediba|382|289
1|seeda|339|297
1|segene|381|307
1|sekhutlong|382|294
1|sekretarispan|353|296
1|selosesha|378|296
1|senekal|407|260
1|sertyn|355|332
1|serwalo|377|296
1|sheridan|424|269
1|shoongesig|377|331
1|sibton|379|305
1|sibylia|392|299
1|sigma myn|414|199
1|sipres|348|293
1|skaapkraal|373|332
1|skandinawiedrif|386|203
1|skatfontein|377|344
1|skemer|335|329
1|skietboek|366|352
1|skiethoek|360|334
1|skoonsig|374|301
1|skoonvlakte|337|305
1|slabberts|427|264
1|slagterskop|343|337
1|slangfontein|369|305
1|smaldeel|362|337
1|smithfield|368|337
1|soetfontein|357|312
1|soetfontein|375|347
1|soetvlei|350|297
1|soetvlei|380|350
1|solferino|383|341
1|somersvlakte|359|334
1|sonderlaag|342|302
1|sonneblom|377|331
1|sonop|362|325
1|sonop|365|339
1|sonskyn|357|304
1|sonskyn|381|329
1|south holme|353|291
1|soutpan|351|276
1|speranza|317|280
1|sperville|360|294
1|spetfontein|383|337
1|spitskop|346|315
1|spitskop|360|312
1|spitskop|376|289
1|spitzkop|343|301
1|spitzkop|366|338
1|spreeufontein|345|333
1|springbok|333|300
1|springbokfontein|348|347
1|springfield|403|268
1|springfontein|338|339
1|springfontein|381|305
1|springkaanfontein|386|309
1|springs|379|307
1|stafpoort|362|332
1|steels drift|474|220
1|stefanus|377|351
1|stellaland|383|313
1|stenekamps kop|427|268
1|sterkfontein|337|351
1|sterkfontein|378|320
1|sterkfontein|379|338
1|sterkstroom|382|352
1|sterkwater|374|344
1|sterlefontein|351|298
1|steunmekaar|331|308
1|steynskraal|338|306
1|steynsrus|405|245
1|stilfontein|370|308
1|stille woning|350|289
1|stillerus|370|300
1|stillerust|338|306
1|stillestroom|351|315
1|stinkhoutfontein|349|321
1|stoomhoek|352|280
1|strydfontein|358|338
1|strydom college|377|294
1|strydpoort|370|351
1|suidelyn|382|335
1|summer pride|358|296
1|sunnydale|372|345
1|sunnyside|383|319
1|sunnyside|401|202
1|susannas rust|424|251
1|suurbult|388|308
1|swartfontein|368|320
1|swartfontein|442|244
1|swartfontein 1|385|332
1|swartfontein 2|375|348
1|swartjan|352|294
1|swartkoppies|330|327
1|swartlaagte|367|331
1|sweet valley|481|229
1|sweetfontein|378|329
1|swesterpan|337|291
1|swinburne|466|261
1|tabane|377|298
1|tafu|443|281
1|talla|381|287
1|talsen|325|247
1|tandem|403|298
1|tebang|448|270
1|tempe|355|291
1|tevrede|370|291
1|thaba nchu|379|296
1|thaba phatshawa|389|300
1|thabong|378|245
1|thalassa|375|305
1|thbong ext 6|377|245
1|the bend|350|306
1|the chase|339|290
1|the cliff|376|308
1|the hall|350|308
1|the haven|404|293
1|the junction|376|356
1|the poplars|378|308
1|the willows|351|298
1|the willows|376|353
1|the willows|388|310
1|theoville|412|196
1|theunissen|374|263
1|thorisong|432|255
1|thorley|377|309
1|three sisters|381|301
1|thubisi|376|294
1|tieniesrand|362|313
1|tierhoek|384|349
1|tiger river|377|292
1|tlankaneng|404|349
1|tlholong|445|260
1|torbrek|362|309
1|traacha|368|340
1|trompsburg|341|330
1|truitjesfontein|358|349
1|tshiame|456|260
1|tumahole|402|202
1|turflaagte|357|296
1|twee spruit|445|252
1|tweefontein|352|312
1|tweefontein|382|303
1|tweefontein|459|264
1|tweefout|379|354
1|tweeling|439|228
1|tweelingdrift|354|325
1|tweespruit|386|295
1|tweespruit|354|319
1|tweespruit|442|245
1|tweevlei|375|355
1|twellsdale|384|333
1|twishoek|441|264
1|twyfelfontein|341|307
1|twyfelfontein|359|326
1|tylden|379|308
1|uitenhagesdoorn|332|302
1|uithoek|343|289
1|uithoek|381|308
1|uitkyk|338|307
1|uitkyk|370|287
1|uitkyk|427|273
1|uitkyk 3|358|333
1|uitzicht|361|349
1|uitzicht|364|325
1|umballa|382|343
1|union|361|332
1|universitas|355|293
1|ursula|351|288
1|uysklip|372|303
1|uysklip|384|310
1|vaal|419|196
1|vaalbank|353|325
1|vaalbank 2|369|313
1|vaalbank 3|373|307
1|vaalburg|450|260
1|vaalkraal|358|309
1|vaalkraal|367|312
1|vaalpark|415|196
1|vaalspruit|377|326
1|vaarvel|446|261
1|van heerdenskraal|344|295
1|van reenen|470|262
1|van stadensrus|385|328
1|van tonderspoortjie|339|304
1|van wyksrus|365|335
1|vanzylsplaas|395|299
1|ventersburg|389|250
1|venterskroon|361|322
1|venterskroon|394|201
1|verdun|364|347
1|verfkraal|355|322
1|vergaderrand|374|347
1|verkeerdevlei|376|281
1|verkykerskop|466|243
1|vermont|370|326
1|vetmaakfontein|374|330
1|victor|333|266
1|vierfontein|376|209
1|viljoensdrif|418|194
1|viljoenskroon|383|214
1|villiers|442|207
1|vinkelfontein|382|350
1|virginia|380|251
1|visgat|345|330
1|visgat|376|344
1|visserskop|347|326
1|vlakfontein|353|331
1|vlakfontein|359|307
1|vlakfontein|373|336
1|vlaklaagte|340|289
1|vlaklaagte|424|215
1|vlakleegte|356|253
1|vlakplaas|389|290
1|vleispruit|378|338
1|vnooifontein|356|346
1|vogelfontein|356|313
1|voorharts|367|346
1|voorwaarts|333|298
1|vorstersvlakte|361|339
1|vrede|462|223
1|vrede|341|300
1|vrede|367|325
1|vredefort|398|206
1|vredepoort|349|297
1|vredevlei|332|328
1|vryheid|376|337
1|vrywoning|383|292
1|waaipoort|370|339
1|waaipoort|380|343
1|wanda|292|312
1|warden|455|240
1|wasbank|364|317
1|waterbron|351|287
1|waterbult|472|238
1|waterford|373|340
1|waterkloof|323|341
1|waterland|392|296
1|waterloo|351|295
1|waterpas|370|301
1|waterpaslaagte|323|276
1|waterval|343|309
1|waterval|363|326
1|waterval|367|292
1|weiveld|407|204
1|welbedacht|342|294
1|welbedacht|396|292
1|welgedaap|366|317
1|welgestreden|399|299
1|welkom|375|246
1|welkom|335|288
1|welkon|368|344
1|weltevrede|345|315
1|weltevrede|351|319
1|weltevrede|353|290
1|weltevrede|369|330
1|weltevrede|412|199
1|weltevrede nedersetting|404|215
1|weltevrede oos|368|308
1|weltevreden|379|351
1|welverdiend|364|314
1|welverdiend|448|208
1|wepener|386|317
1|werda|336|304
1|werda 1|356|350
1|wesselsbron|362|241
1|weston|356|309
1|westree|357|327
1|whitehills|399|293
1|whites|384|246
1|whites|384|247
1|wildealskloof|357|289
1|wildebeesfontein|363|318
1|wildebeesfontein|363|331
1|wildebeeslaagte|397|267
1|wildebeestlaagte|365|348
1|wilgedraai|386|313
1|wilgehof|356|293
1|wilgerfontein|353|325
1|wilgevlei|465|218
1|wilhelmshohe|351|303
1|willow park|379|306
1|willows|351|297
1|willows|356|293
1|winburg|385|268
1|windpoort|375|352
1|winkelpos|377|230
1|winnie mandela|365|275
1|witlaagte|356|327
1|witsieshoek|449|268
1|wolfkop|351|293
1|woltemede|363|349
1|wolwedrift|332|281
1|wolwehoek|414|202
1|wolwekop|373|306
1|wolweleegte|356|324
1|wolwepan|368|319
1|wonderklip|353|305
1|wonderkop|389|299
1|woodbridge|378|304
1|woodbridge|378|305
1|woodlands|351|296
1|workshop|387|326
1|yestervarkfontein|367|333
1|york|383|300
1|yoxford|379|305
1|yuleton|375|306
1|zamdela|415|199
1|zanddraai|449|240
1|zastron|387|341
1|zeekoegat|380|344
1|zevenjaarsfontein|378|350
1|zuurfontein|378|322
1|zuurspruit|362|319
2|actonville|431|173
2|agavia|411|168
2|akasia|424|150
2|alberton|425|175
2|alberton north|425|174
2|albertskroon|419|171
2|albertynsville|415|175
2|aldarapark|420|170
2|alexandra|424|169
2|allens nek|417|170
2|alrapark|439|182
2|alrode|425|177
2|alsef ah|417|168
2|althea|417|182
2|amandasig|424|151
2|annaton|417|186
2|annlin|427|151
2|antwerp|426|169
2|arcadia|428|154
2|arcon park|418|190
2|aston manor|429|168
2|aston woods|439|175
2|atholl gardens|423|169
2|atlasville|431|171
2|atteridgeville|423|155
2|auckland park|420|172
2|avalon|425|168
2|avondzon|437|155
2|bagale|408|167
2|bakerton|437|174
2|balmoral|418|185
2|bantjesloo|419|173
2|baragwanath|420|175
2|barbeque downs|423|165
2|bardene|429|171
2|barrage|409|196
2|bartlett|429|171
2|bassonia|423|176
2|baviaanspoort|433|151
2|beckedan|410|167
2|beckendan|409|168
2|bedford gardens|425|172
2|bedfordview|425|172
2|bedworth park|416|193
2|bekkersdal|410|176
2|benmore gardens|422|168
2|benoni|432|172
2|benrose|423|173
2|berea|422|172
2|bergbron|419|171
2|bhongwem|411|171
2|birchleigh|429|168
2|blackheath|419|170
2|blairgowrie|421|169
2|blignautrus|418|181
2|blinkpoort|437|187
2|bloubosrand|419|165
2|blue valley golf estate|424|162
2|blyvooruitzicht|399|181
2|boekenhoutfontein|423|144
2|boipatong|415|192
2|boitumelo|414|187
2|boksburg|430|173
2|boksburg north|429|173
2|boltonia|411|169
2|bon accord|428|149
2|bonaero park|430|169
2|booysens|421|174
2|bophelong|413|193
2|boskruin|419|168
2|bosmont|419|172
2|braamfontein|421|172
2|brackendowns|424|178
2|brackenhurst|424|177
2|brakfontein|449|164
2|brakpan|434|174
2|brakpan north|432|174
2|bram fischerville|414|172
2|bramley|423|169
2|brandvlei|405|170
2|breaunanda|414|169
2|brenthurst|434|175
2|brentwood park|431|170
2|breswol ah|438|169
2|brinks vlakfontein|413|172
2|brixton|420|172
2|broadacres|420|164
2|bromhof|419|168
2|bromona|432|151
2|bronkhorstspruit|447|157
2|bronkhorstspruit nu|436|165
2|brooklyn|429|155
2|bruma|424|172
2|bryanston|421|166
2|bultfontein|438|181
2|bynespoort|437|150
2|capital park|427|153
2|carletonville|399|179
2|casseldale|437|175
2|centurion|427|159
2|cerutiville|439|182
2|chartwell|419|163
2|chartwell west|419|164
2|chiawelo|415|176
2|chief a luthuli park|434|171
2|chloorkop|427|166
2|chrissiefontein|422|188
2|claremont|425|153
2|clayville|428|163
2|clubview east|427|158
2|clubview west|426|158
2|colbyn|429|154
2|constantia kloof|417|170
2|constantiapark|430|156
2|coronationville|420|172
2|country view|425|162
2|craighall|421|169
2|craighall park|421|170
2|cresta|420|170
2|crown douglas|453|158
2|crown garden|421|175
2|croydon|427|170
2|culemborgpark|409|172
2|cullinan|439|151
2|dainfern|420|164
2|dainfern ridge|421|164
2|daleside|423|185
2|dalpark|432|175
2|dalview|433|175
2|dancornia|406|169
2|danville|425|154
2|danville ext 1|424|156
2|darrenwood|420|170
2|daspoort|426|153
2|daveyton|436|170
2|de deur|418|186
2|de deur estates|418|186
2|denneboom|432|153
2|dersley|435|173
2|devland|417|176
2|devon|448|179
2|diepkloof|428|183
2|diepkloof|419|174
2|diepkloof zone 5|419|175
2|diepsloot|421|162
2|diepsloot west 6|421|161
2|dinwiddie|426|173
2|discovery|417|171
2|dlamini|416|175
2|dobsonville|416|173
2|doornfontein|396|181
2|doornkop|413|174
2|doornpoort|430|150
2|doornrandjies|420|161
2|douglasdale|420|166
2|dowerglen|425|170
2|drie ziek|414|184
2|driefontein country club|403|180
2|droogheuwel|408|172
2|dube|417|175
2|duduza|435|180
2|dukathole|427|174
2|duncanville|418|191
2|dunkeld|422|170
2|dunkeld west|422|170
2|dunnottar|436|179
2|duxberry|422|167
2|eagle canyon|417|168
2|east lynne|430|152
2|east village|403|180
2|eastleigh|426|170
2|eastwood|431|155
2|ebony park|427|164
2|eden glen|426|170
2|eden glen ext 60|426|169
2|eden park|425|180
2|edenburg|423|167
2|edendale|426|170
2|edenvale|426|170
2|eerste fabrieke|433|153
2|eersterus|432|152
2|eikenhof|419|178
2|ekandustria|446|152
2|ekangala|447|151
2|elands|408|171
2|elandsfontein|416|180
2|elandsfontein|441|152
2|elandsrivier|441|155
2|elarduspark|430|157
2|eldorado park|417|176
2|eldoradopark|417|177
2|eldoraigne|426|158
2|electron|424|174
2|eljeesee|409|168
2|elmapark|426|171
2|elsburg|427|174
2|elsburg gold mine|409|181
2|emdeni|414|174
2|emmarentia|421|171
2|emmasdale|433|187
2|ennerdale|414|181
2|ennerdale south|415|182
2|equestria|432|155
2|erand|425|164
2|erasmia|424|157
2|erasmuskloof|430|157
2|etwatwa|437|169
2|evaton|415|186
2|evaton west|414|186
2|faerie glen|432|155
2|faerie glen|504|364
2|fairland|418|170
2|fairview|422|173
2|farmall|419|164
2|farrarmere|431|171
2|featherbrooke estate|415|167
2|ferndale|420|168
2|florauna|426|151
2|florida|418|171
2|florida glen|418|171
2|fontainebleau|419|169
2|fordsburg|414|175
2|forfar|442|155
2|fourways|421|165
2|freeway park|429|175
2|garsfontein|431|156
2|geduld|436|174
2|geldenhuis|425|172
2|germiston|426|173
2|gezina|428|153
2|gladysvale|412|160
2|glen austin|426|163
2|glen donald|420|189
2|glenanda|422|175
2|gleneagles|422|175
2|glenharvie|407|180
2|glenhazel|424|170
2|glenmarais|430|167
2|glenvista|422|176
2|gold reef city|421|174
2|golf view|418|182
2|government village|409|173
2|graley|451|155
2|grasmere|415|182
2|greenhills|409|171
2|greenside|421|171
2|greenstone hill|426|169
2|greenview|435|153
2|gresswold|424|170
2|groenkloof|428|155
2|groenpunt|422|198
2|groot elandsvlei|409|170
2|halfway house|425|165
2|hartebeestspruit|442|142
2|hartsenbergfontein|419|181
2|hatfield|429|154
2|hatherley|434|153
2|hazel park|427|175
2|heather bell|432|168
2|heidelberg|433|185
2|hekpoort|407|159
2|helderblom|409|168
2|helderkruin|416|169
2|helenas rust|418|189
2|henley on klip|423|186
2|hennopspark|426|159
2|hercules|426|153
2|heriotdale|425|173
2|hermanstad|426|153
2|heumingfontein|448|182
2|highveld|427|159
2|highway gardens|426|170
2|hillbrow|422|172
2|hillshaven|408|179
2|hillside|407|173
2|hiltonia|413|180
2|holfontein|401|171
2|homestead apple orchards|418|183
2|homestead park|420|173
2|honeydew|418|168
2|honeyvale|426|145
2|horizon view|416|170
2|hornsnek|422|149
2|houghton estate|423|171
2|houtkop|416|189
2|hurlingham|422|169
2|hyde park|422|169
2|inadan|419|165
2|inanda|422|169
2|innesdale|428|153
2|inxiweni|428|165
2|irene|428|159
2|ironside|417|185
2|isando|428|170
2|isidule|435|157
2|isiphetweni|428|166
2|isithame|428|165
2|ivory park|427|164
2|jabavu|417|175
2|jacanlee|420|169
2|jacksons drift|420|178
2|jameson park|435|183
2|jan niemand park|431|152
2|jet park|428|171
2|johannesburg|422|173
2|johannesburg cbd|422|173
2|johannesburg south|420|176
2|jukskei park|420|166
2|kaalfontein|427|164
2|kagiso|413|170
2|kalbasfontein|409|185
2|kameeldrift west|422|152
2|kameelkraal|440|160
2|kameelpoortnek|432|152
2|kate hamel|429|177
2|katlehong|426|178
2|kelland|419|169
2|kelvin|424|168
2|kempton park|429|169
2|kenilworth|422|174
2|kensington|424|172
2|kew|424|169
2|khutsong|396|178
2|kibler park|421|177
2|killarney|422|171
2|kings kloof|413|166
2|klein elandsvlei|407|171
2|klipdrift|433|138
2|klipfontein|440|185
2|klipfontein|423|157
2|kliprivier|421|188
2|kloofendal|416|170
2|kloofsig|428|157
2|kocksoord|408|173
2|koedoe|421|160
2|komnader|405|161
2|krauseville ah|421|154
2|kromdraai|413|164
2|kromdraai|430|142
2|krugersdorp|412|168
2|krugersdorp north|412|168
2|krugersdorp west|411|168
2|kwamhlanga|446|141
2|kwathema|435|176
2|kya sands|418|165
2|kyalami|423|164
2|kyalami park|423|164
2|la guelderland|427|142
2|lady selborne|425|152
2|lakefield|431|172
2|lakeside|426|168
2|lambton|427|174
2|langaville|434|178
2|langlaagte|422|179
2|lanseria|418|162
2|laudium|424|156
2|lavenir|432|150
2|laversburg|438|182
2|lawley|414|180
2|lawley estate|413|180
2|lawley south|414|181
2|leeudoorn mine|405|182
2|leeukraal dos|431|138
2|leeuwfontein|433|151
2|lenasia|414|177
2|lenasia ext 1|414|177
2|lenasia ext 13|415|177
2|lenasia ext 2|414|178
2|lenasia ext 5|415|177
2|lenasia south ext 4|414|178
2|lenteland|417|188
2|leondale|427|177
2|lewisham|414|169
2|libradene|429|174
2|linbro park|425|168
2|lindelani village|435|172
2|linden|420|170
2|lindequesdrif|405|195
2|linksfield north|424|171
2|little falls|416|169
2|lochvaal|409|195
2|lombardy east|425|169
2|lone hill|421|165
2|longmeadow east|425|169
2|lotus gardens|423|154
2|loumarina|408|170
2|lyndhurst|424|170
2|lynnwood|430|154
2|lynnwood glen|430|155
2|lynnwood manor|430|155
2|lynwood glen|430|155
2|lyttelton|428|157
2|maanhaarrand|401|161
2|mabopane|423|144
2|mackenzieville|439|182
2|madeteleli|413|162
2|magaliesburg|404|164
2|magalieskruin|429|151
2|mahube valley|435|152
2|makometsane|454|128
2|malanshof|419|168
2|malvern|424|173
2|mamello|429|200
2|mamelodi|433|153
2|mamelodi east|433|151
2|mamelodi west|434|152
2|mapetla|415|175
2|maraisburg|418|172
2|marievale|438|179
2|marister|432|168
2|marlands|427|172
2|marokolong|431|139
2|marshalltown|422|173
2|mavimbela|425|179
2|mayfair west|420|172
2|mckay|419|190
2|meadowbrook|426|171
2|meadowdale|427|171
2|meadowlands|416|173
2|meadowlands zone 3|416|173
2|melrose|422|170
2|melrose estate|422|170
2|melville|421|172
2|menlo park|431|155
2|menlyn|430|155
2|menlyn park|430|155
2|meule|440|150
2|meyerspark|432|154
2|meyerton|421|187
2|meyerton farms|420|187
2|mid ennerdale|415|182
2|midrand|425|163
2|midstream|428|161
2|mngadi|426|179
2|modderfontein|426|168
2|mofolo|416|175
2|mogale city|404|164
2|mohlakeng|409|174
2|molapo|415|175
2|moleleki|427|180
2|moleleki ext 3|427|180
2|moletsane|415|175
2|monavoni|424|160
2|mondeor|420|176
2|montana|430|151
2|montgomery park|420|171
2|montroux|420|170
2|monument park|429|156
2|mooikloof|433|158
2|mooiplaas|424|157
2|mooka|423|153
2|moregloed|429|153
2|moreletapark|431|157
2|morningside|423|168
2|morningside manor|423|167
2|moroka|416|175
2|mount hope|443|141
2|mulbarton|422|176
2|muldersdrift|415|166
2|muldersdriseloop|415|166
2|munsieville|411|167
2|naledi|414|175
2|nancefield|417|177
2|natalspruit|426|177
2|nellmapius|433|154
2|new modder|433|172
2|new state areas|436|175
2|newclare|423|173
2|newlands|430|156
2|newlands|419|172
2|newtown|421|173
2|nigel|438|182
2|noordgesig|418|174
2|noordheuwel|413|168
2|noordwyk|425|163
2|norkem park|428|166
2|norscot|421|166
2|north riding|419|166
2|northcliff|419|170
2|northdene|398|181
2|northdene|423|166
2|northmead|432|171
2|norwood|423|171
2|nuffield springs|437|176
2|oberholzer|398|179
2|oberholzer settlement|395|179
2|olievenhoutbos ext 36|423|160
2|olifantsfontein|429|162
2|olivedale|419|167
2|onderstepoort|427|150
2|onverwacht|442|148
2|oos driefontein|402|180
2|ooster|407|171
2|ophir|420|186
2|ophirton|421|174
2|orange farm|416|184
2|orange grove|424|171
2|orient hills|406|166
2|orlando|418|175
2|orlando east|418|174
2|orlando west|417|174
2|ottosdrif|411|193
2|paardekraal|416|172
2|palm ridge|426|181
2|panpoort|436|153
2|parkdene|429|174
2|parkhurst|421|170
2|parkmore|422|168
2|parkrand|430|174
2|parktown|421|172
2|parktown north|421|170
2|parkview|421|171
2|paulshof|422|166
2|payneville|437|173
2|peacehaven|418|192
2|percydale|443|155
2|petit|434|168
2|petronella|429|144
2|pienaarsrivier nedersetting|431|137
2|pienaarville|412|168
2|pierre van ryneveld|429|158
2|pimville|417|176
2|pimville zone 7|417|175
2|pinedene|429|161
2|poortje|412|183
2|pretoria|427|154
2|pretoria central|427|154
2|pretoria east|429|154
2|pretoria north|427|151
2|pretoria south|427|155
2|pretoria wes|426|154
2|pretoria west|426|154
2|primrose|426|172
2|prinshof|428|153
2|protea|415|176
2|protea north|414|176
2|protea ridge|411|166
2|protea south|414|176
2|putfontein|435|169
2|pylpunt|431|146
2|pyramid|429|147
2|queenswood|429|153
2|quellerina|418|171
2|rabie ridge|426|165
2|radebe|426|179
2|radiokop|417|169
2|ramotse|431|138
2|randburg|420|168
2|randfontein|410|172
2|randfontein south|409|175
2|randgate|409|171
2|randhart|424|176
2|randjesfontein|425|162
2|randpark|419|169
2|randridge|407|170
2|randvaal|424|182
2|randvaal|422|186
2|rant en dal|412|167
2|ratanda|432|187
2|ravenswood|430|172
2|rayton|440|154
2|redan|419|190
2|reiger park|428|174
2|renos|415|162
2|renosterspruit|417|159
2|rensburgdorp|434|186
2|rethabiseng|446|153
2|rhenosterfontein|441|134
2|rhodesfield|429|169
2|riamarpark|446|156
2|richmond|418|193
2|ridgeway|420|174
2|rietfontein|406|181
2|rietfontein|416|166
2|rietfontein|428|152
2|rietondale|428|153
2|rietvallei|412|173
2|rietvalleirand|430|158
2|rikasrus|405|175
2|risidale|420|170
2|riverlea|419|173
2|riversdale|422|189
2|riverside|432|152
2|rivonia|422|166
2|robertsham|421|174
2|robertville|418|172
2|robin hills|420|169
2|robindale|420|169
2|rodora|402|173
2|roodekrans|415|169
2|roodeplaat|433|150
2|roodepoort|416|171
2|roodia|413|194
2|rooihuiskraal|426|160
2|rooihuiskraal noord|425|159
2|rooiwal|427|145
2|roosevelt park|420|171
2|roseacre|423|174
2|rosebank|422|170
2|rosettenville|422|174
2|rosherville|426|172
2|roshnee|418|187
2|rosslyn|424|149
2|rossmore|420|172
2|rothdene|420|189
2|ruimsig|416|168
2|rust ter vaal|418|188
2|rynsoord|433|172
2|salvokop|424|154
2|sandhurst|422|169
2|sandhurts|422|169
2|sandown|423|169
2|sandringham|424|170
2|sandton|422|169
2|saulsville|422|155
2|saxonwold|422|171
2|schapenrust|434|175
2|seberuberung|410|181
2|sebokeng|415|187
2|sebokeng unit 12|414|187
2|sebokeng unit 14|414|188
2|section d|447|152
2|selby|422|173
2|selcourt|436|177
2|selection park|436|176
2|senaoane|416|176
2|seringkop|446|144
2|sesfontein|434|168
2|sharonlea|419|167
2|sharpeville|416|192
2|silbermanspos|424|140
2|siluma view|426|180
2|silverfields|414|169
2|silverlakes|434|155
2|silverton|432|153
2|sinoville|428|151
2|sonderwater|440|152
2|sonlandpark|417|189
2|sonnedal|417|166
2|soshanguve|424|143
2|soshanguve h|424|145
2|soshanguve l|424|145
2|soshanguve m|423|145
2|soshanguve ww|423|146
2|soshanguve x|425|142
2|south crest|424|175
2|south hills|424|174
2|southdale|421|174
2|southdene|398|181
2|soutpan|424|140
2|soweto|415|175
2|spartan|428|169
2|sphinx|428|148
2|springfield collieries|418|189
2|springs|437|175
2|springs|435|175
2|spykerras|430|142
2|stil gelee|430|148
2|stofberg gedenkskool|423|199
2|strathavon|423|168
2|stretford|415|184
2|strubens valley|417|169
2|strubenvale|437|175
2|strydfontein|422|149
2|strydompark|419|168
2|suideroord|421|176
2|sundowner|418|167
2|sunninghill|423|166
2|sunnyside|428|154
2|sunward park|429|175
2|susterstroom|454|146
2|swartspruit|421|153
2|sybrandskraal|443|143
2|tarlton|408|168
2|tembisa|429|165
2|ten acre|407|175
2|tetema|451|150
2|thabakhubedu|465|137
2|the drift|415|166
2|the highlands|431|156
2|the reeds|425|160
2|the village|398|181
2|themba|430|139
2|thembisa|429|164
2|thembisile|452|148
2|theresapark|425|151
2|thorndale|403|162
2|three rivers|420|191
2|thulani|414|173
2|tierpoort|436|159
2|toekomsrus|410|173
2|tokoza|425|179
2|trevallyn|419|165
2|triomf|420|172
2|tsakane|434|179
2|turffontein|422|174
2|tweefontein|438|148
2|vaal marina|429|200
2|vaalplaas|452|150
2|vaalview|411|194
2|valhalla|426|156
2|valley settlements|421|186
2|van der merwe|438|153
2|van der merweskroon|418|189
2|van riebeck park|427|168
2|van wyksrus|416|178
2|vanderbijlpark|415|194
2|vanderbijlpark ce 2|414|193
2|vasfontein|429|145
2|venterpos west|407|175
2|venterspos|407|176
2|vereeniging|418|192
2|verena|457|143
2|victory park|421|170
2|villieria|429|153
2|vlakplaas|409|190
2|vleikop|404|175
2|voortrekkerhoogte|425|156
2|vorna valley|424|164
2|vosloorus|428|179
2|vrededorp|423|173
2|waaikraal|445|164
2|wadeville|427|175
2|walkerville|419|182
2|wallmannstal|432|145
2|wallmannsthal|431|144
2|waltloo|432|153
2|wapadrand|432|155
2|waterdal|416|188
2|waterkloof|429|155
2|waterkloof glen|430|155
2|waters edge|398|178
2|wattville|431|173
2|waverley|423|170
2|waverley|430|152
2|webber|427|174
2|welbekend|438|162
2|welgedag|438|173
2|welomlambo|428|165
2|weltevredenpark|418|170
2|weltevreedenpark|417|170
2|welverdiend|394|180
2|wemmer|421|173
2|wes rand|411|177
2|wespark|425|154
2|west rand garden estate|408|176
2|westbury|419|172
2|westcliffe|421|171
2|westdene|398|181
2|westdene|420|172
2|westergloor|410|173
2|western areas|410|179
2|western township|416|171
2|westford|424|153
2|westonaria|408|177
2|wheatlands|406|173
2|wierdapark|425|159
2|wierdapark|426|159
2|wilgeheuwel|417|169
2|wilgerivier|452|157
2|willowdene|419|176
2|wilrow park|415|169
2|winchester hills|421|175
2|windsor|420|169
2|windsor glen|419|169
2|wingate park|430|157
2|winternest|425|150
2|winterveldt|421|140
2|witfield|428|172
2|witpoortjie|414|171
2|wonderboom|427|151
2|wonderboom south|428|152
2|wonderfontein|452|156
2|woodmead|423|166
2|wychwood|425|173
2|wylies farm|424|154
2|wynberg|423|169
2|yeoville|423|172
2|ystervarkfontein|446|147
2|ystervarkfontein|447|148
2|zithobeni|446|155
2|zola|414|174
2|zondi|415|174
2|zonkizizwe|427|181
2|zonnehoeve|416|167
2|zwartkop|427|159
3|aboyne|565|274
3|acme|571|271
3|acton homes|471|273
3|adams college|522|330
3|addington|530|323
3|agatha|519|255
3|ahrens|519|290
3|albert falls|508|306
3|albert park|529|323
3|alcockspruit|492|243
3|alderly|504|335
3|allerton|512|351
3|aloe corner|504|325
3|aloe park|485|270
3|alton|564|278
3|altona|536|221
3|alva|507|267
3|amandawe|518|339
3|amanzana|460|279
3|amatata|523|313
3|amatikulu|547|289
3|amatikwe|526|316
3|ambleside|509|303
3|amiel park|490|236
3|anerley|510|356
3|appelsbosch|523|303
3|arbor park|490|237
3|arboretum|566|278
3|arborville|514|343
3|ardee|506|345
3|ardmore|474|288
3|ashburton|509|315
3|ashley|496|310
3|ashton|537|301
3|assagay|517|319
3|assina|486|309
3|atherstone|505|320
3|athlone|529|321
3|austerville|527|326
3|avocadale|486|327
3|avondale|511|329
3|babanango|531|262
3|balgowan|494|304
3|ballengeich|491|242
3|ballito|536|310
3|ballitoville|536|310
3|bambela|555|269
3|bandlabathwa|535|243
3|banginyama|493|356
3|bangonomo|561|236
3|bassonsdrif|514|277
3|baviaanskrantz|519|293
3|bayete|531|275
3|bayhead|528|324
3|baynesfield|505|319
3|bayview|525|325
3|beckenham|489|355
3|bedat|515|316
3|beersheba|480|320
3|belhambra|495|281
3|bellair|526|324
3|bellevue|452|343
3|bennezar|544|228
3|berea|528|323
3|berea west|526|322
3|bergview|471|288
3|bergville|469|277
3|besters|479|264
3|bethel|560|225
3|bhicini|558|245
3|bhokweni|565|221
3|bhukubhukwini|574|217
3|bishopstowe|509|311
3|blaauwbosch|495|238
3|blaauwkrantz|487|281
3|blackburn|547|286
3|blackmoor|472|324
3|blarney|500|322
3|bloemendal|501|296
3|bloemendal|530|240
3|bluff|528|325
3|blythedale beach|541|303
3|bo|507|266
3|bon accord|452|342
3|bonds drift|543|295
3|bonjaneni|455|275
3|borderland estate|498|368
3|boschfontein|460|353
3|boshoek|541|229
3|boston|491|315
3|bothas hill|519|317
3|bothas hill|519|318
3|bottlebrush|524|325
3|brackenham|566|276
3|braemar|499|368
3|brakfontein|527|247
3|brechen|467|329
3|brighton beach|528|326
3|brookdale|528|316
3|brookes|484|313
3|brookland|484|352
3|brooklands|498|350
3|brooklyn|540|284
3|broteni|481|314
3|brown stones|492|296
3|bruntville|493|297
3|bruyns hill|516|306
3|bucklands farm|477|312
3|buckquoy|484|318
3|buffelsdraai|527|314
3|bululwane|546|244
3|bulwer|484|321
3|burford|484|264
3|burners|473|310
3|burnside|486|353
3|bushyvales|503|366
3|busingatha|456|276
3|buxedeni|559|246
3|by products|496|258
3|byrne|499|322
3|calrossie|507|253
3|calvert|522|246
3|camperdown|512|317
3|canelands|530|313
3|cars end|494|330
3|cartriff|505|334
3|cathkin park|471|288
3|cato manor|526|323
3|cato ridge|513|318
3|caversham glen|523|322
3|cecelia|488|243
3|cedara|502|310
3|cedarville|458|344
3|centenary park|528|318
3|centocow|482|329
3|charlestown|488|222
3|chase valley|505|310
3|chatsworth|524|325
3|chatwall|463|350
3|chatwell|499|343
3|chesterville|526|322
3|cibelichle|485|314
3|cibini|459|336
3|clairwood|528|325
3|clan syndicate mill|510|303
3|claredon|505|312
3|clarevale|489|355
3|claridge|506|310
3|clausthal|520|339
3|clavis|488|223
3|cleland|507|314
3|clermont|524|320
3|clonleigh|522|245
3|cold place|501|344
3|coleford|473|327
3|colenso|486|277
3|collessie|511|274
3|con amore|462|347
3|conningarth|457|340
3|convention|466|343
3|cool air|515|302
3|coolgardie|510|341
3|cooperdale|477|349
3|copesville|507|310
3|coronation|530|233
3|coronation road|530|233
3|costmore|478|318
3|covington|548|278
3|cowies hill|524|321
3|craig side|503|328
3|craigieburn|519|337
3|cranswick|500|343
3|creighton|486|330
3|cremin|490|265
3|crestholme|522|317
3|cromwell|491|339
3|crossmoor|523|324
3|crystal waters|497|341
3|cungewane|524|267
3|currys post|497|302
3|cutting|527|322
3|cymru|507|348
3|cyrildene|560|277
3|dalibho|525|303
3|dalton|515|302
3|dannhauser|494|247
3|darnall|541|299
3|dassenhoek|521|322
3|dawncrest|525|321
3|dayeni|548|250
3|deemount|487|356
3|delville|467|277
3|delville|550|287
3|denny dalton|537|258
3|denny dalton|538|257
3|densainagar|533|313
3|dewdrop|475|270
3|deyi|498|348
3|dingimbiza|507|349
3|dingle|504|346
3|dlebe|540|252
3|dlebe|541|252
3|dlomodlomo|547|240
3|doc wilson point|500|372
3|dokolwani|564|221
3|dolwana|526|272
3|dongothuli|560|244
3|donnybrook|488|326
3|doonside|523|332
3|doornkloof|526|231
3|doornkloof|531|308
3|dragon peaks|472|288
3|drakensberg garden|465|318
3|droogdal|488|251
3|drummond|517|319
3|dududu|513|338
3|dududu|514|337
3|duffs road|528|318
3|dukuza|464|277
3|dunbarton|544|293
3|dundee|501|253
3|dunudunu|514|261
3|durban|529|323
3|durban central|529|323
3|durban north|529|321
3|durban point|530|323
3|durnacol|493|248
3|durslade|510|327
3|dwarsrand|544|227
3|e dazini|480|327
3|earlsfield|526|320
3|eastlyn|493|329
3|ebayala|548|266
3|ebayala|558|265
3|eboshi|483|292
3|echane|517|308
3|edashi|480|292
3|eden|498|364
3|edendale|504|314
3|edokodweni|550|291
3|eedeswold|507|357
3|eensgevonden|521|260
3|effingham heights|529|319
3|efikesuthe|489|320
3|egolokodo|523|329
3|egolomi|533|309
3|egoqweni|514|332
3|ekombe|524|273
3|ekubusisweni|508|344
3|ekuhlengeni|535|244
3|ekupholeni|501|325
3|ekuthokozeni|519|276
3|ekuthuleni|480|320
3|ekuthuleni|514|310
3|ekuthuthukeni|521|251
3|ekutuleni|543|275
3|ekuvukeni|498|266
3|elandskop|464|349
3|elandskop|481|301
3|elandskraal|511|266
3|elandslaagte|490|263
3|elandsriver|493|315
3|elangeni|516|320
3|elgin|566|236
3|ellingham|556|273
3|elupepeni|498|346
3|elysium|515|348
3|emabuyeni|563|272
3|emachobeni|564|210
3|emadundube|520|327
3|emafakatini|497|314
3|emahhukwini|472|265
3|emakhekheni|475|290
3|emangidini|521|267
3|emangwasha|570|218
3|emangweni|478|285
3|emanyuka|568|221
3|emanzimtoti|524|331
3|emaqeleni|554|285
3|emaswazini|496|315
3|ematikwe|526|315
3|ematimatolo|522|293
3|ematshana|559|277
3|embadleni|569|203
3|emberton|521|320
3|embo|516|334
3|emboloba|548|218
3|emboni|505|299
3|embulwane|524|295
3|embuyeni|523|311
3|emdloti|532|315
3|emdutshini|491|321
3|emevamhlophe|557|277
3|emfulumane|477|327
3|emgadleteni|500|327
3|emgidweni|528|318
3|emhlwaneni|481|260
3|emibuzweni|483|264
3|emkhohlwa|488|319
3|emkhomazi|521|337
3|emkhuze|565|231
3|emlaza|524|327
3|emmaus|470|282
3|emngcelen|565|204
3|emngwenya|510|332
3|emnyangweni|476|290
3|emona|532|310
3|emondlo|518|246
3|emoyeni|573|247
3|empangeni|560|278
3|empembeni|564|281
3|emuziwezinto|516|341
3|emvelazitha|545|219
3|emvunyane|520|249
3|endalini|543|218
3|endlayangubo|553|278
3|endlondlweni|542|293
3|endulinde|542|289
3|engedleni|531|309
3|engqekweni|500|327
3|enhlahlehi|520|247
3|enhlalakahle|503|281
3|enhlanhleni|507|269
3|enkanyisweni|521|329
3|enkoneni|495|350
3|enkovukeni|595|202
3|enkuthu|479|261
3|enkwenkwe|549|275
3|enseleni|565|274
3|ensingweni|551|286
3|ensutha|517|313
3|entembani|500|315
3|entshangwe|516|318
3|entumeni|540|282
3|entumeni mission|540|282
3|enyoni|545|291
3|epsom|483|325
3|erfpach|521|222
3|escombe|525|324
3|eshane|522|292
3|eshowe|545|283
3|esibhoweni|579|221
3|esibongile|501|254
3|esidakeni|545|219
3|esigodaneni|499|363
3|esikhaleni|560|282
3|esikhawini h|561|282
3|esitheza|569|268
3|esivule|543|218
3|esperanza|516|343
3|esseldene|494|309
3|essenwood|528|322
3|estcourt|487|288
3|ethandizwe|590|205
3|ethelizolo|593|199
3|ethels drive|462|274
3|etholeni|500|264
3|evelabusha|590|212
3|everdon|501|306
3|evutha|545|289
3|eyrie|516|326
3|ezakheni|489|272
3|ezibomvu|520|250
3|ezimbokodweni|525|329
3|ezimbokodweni|524|329
3|ezindongeni|582|228
3|ezinyosini|481|293
3|fairfield|496|339
3|fairfield|507|342
3|fairfield mill|514|295
3|fairleigh|490|237
3|fairview|488|331
3|fairview|560|278
3|fasimba|554|276
3|feessaal|532|253
3|felixton|560|281
3|ferrby|496|333
3|fettercairn|469|332
3|finchley|494|340
3|fitty park|495|270
3|flamingo heights|531|311
3|flentershoek|492|229
3|flnnland|529|325
3|folweni|521|328
3|forest haven|529|316
3|forest hills|522|319
3|forest ranger|471|290
3|forest view|484|325
3|fort crealock|549|290
3|fort louis|526|263
3|fort nottingham|489|305
3|frankland|506|354
3|franklin|473|342
3|fraser|534|309
3|freeland park|519|340
3|frere|484|283
3|friedenau|510|344
3|frischgewaagd|527|221
3|frome|509|355
3|ga malakhe|504|362
3|gailynn|480|324
3|gala|482|325
3|gamalakhe a|504|362
3|game warden|474|299
3|game wood|480|298
3|gansa|494|355
3|gaqangezandla|554|276
3|garden castle|465|322
3|gaybrook|482|350
3|gcilima|501|366
3|geluksburg|469|268
3|gezinsila|546|283
3|gillitts|521|320
3|gledhow|538|303
3|glen ashley|530|319
3|glen avon|511|294
3|glen bain|493|331
3|glen echo|511|349
3|glen hills|529|319
3|glen mill|533|300
3|glencoe|497|254
3|glendale|505|358
3|glendean|500|297
3|glenfield|510|355
3|glenmore beach|501|370
3|glenside|494|292
3|glenwood|507|312
3|glenwood|528|323
3|gluckstadt|530|246
3|godeni|566|250
3|godlogodlwane|572|216
3|goje|537|258
3|golela|560|218
3|gologodo|522|328
3|golokodo ensimbini|523|328
3|golweni|575|240
3|gomane|488|313
3|good hope|553|286
3|goqokazi|527|315
3|goxe|464|354
3|grantham park|560|278
3|grantleigh|479|281
3|greendale park|500|307
3|greenhill|503|322
3|greenwood park|529|320
3|greylands|534|309
3|greystorie|485|291
3|greystreet complex|529|323
3|greytown|514|290
3|greyville|529|322
3|groenkloof|502|223
3|groenvlei|500|224
3|grosvenor|528|325
3|groutville|537|304
3|grove end|529|316
3|guliga|510|342
3|gunjana|505|273
3|gusenzamo|552|254
3|hambanathi|532|310
3|hambrook|472|272
3|hamewith|554|285
3|hammarsdale|516|320
3|hansonia|482|316
3|harbour|529|323
3|harburg|519|304
3|harden heights|515|298
3|harding|488|352
3|harrison|515|318
3|hartlea|470|325
3|hattingspruit|497|250
3|havenside|525|326
3|hayfields|507|313
3|hazeldene|511|350
3|hazelmere|530|312
3|heatonville|556|274
3|hela hela|496|325
3|helpmekaar|507|265
3|henburg park|490|297
3|herrwood park|531|317
3|hesselwood|512|291
3|hibberdene|513|352
3|highbury|482|323
3|highfield|553|287
3|highflats|499|340
3|highlands|535|299
3|highridge|538|301
3|hildesheim|520|225
3|hillandale|534|304
3|hillary|526|324
3|hillcrest|520|319
3|hillside|461|351
3|hilltop|483|314
3|hilton|503|310
3|himeville|475|318
3|hlaba|507|348
3|hlabisa|560|252
3|hlahlindlela|518|248
3|hlalanathi|571|226
3|hlambanyathi|556|253
3|hlangasa|558|273
3|hlathikhulu|524|304
3|hlazakazi|518|262
3|hlobane|528|235
3|hlokozi|502|344
3|hlomantethe|521|306
3|hlomohlomo|546|235
3|hluhluwe|574|247
3|hluku|492|354
3|holy cross|552|287
3|home farm|478|270
3|homewood|498|311
3|hopewell|506|320
3|hopewell|507|320
3|howick|500|307
3|huletts|561|277
3|hutton heights|490|236
3|hylton|504|298
3|ibisikululwa|488|346
3|ichubo|562|281
3|ifafa|513|346
3|ifafa beach|516|348
3|illovo beach|523|333
3|imbali|505|314
3|impendle|487|312
3|inanda|526|313
3|inanda|526|317
3|inanda seminary|525|316
3|inchanga park|516|317
3|ingogo|488|229
3|ingwavuma|564|211
3|inkunzana|552|278
3|inyamane|567|213
3|isandlwana|462|280
3|isinembe|531|307
3|isipingo|525|328
3|isipingo beach|526|329
3|isipingo rail|526|328
3|island view|529|324
3|islay|509|321
3|islington|489|336
3|ispongo|521|335
3|ivanhoe|499|344
3|ixopo|495|335
3|izingolweni|497|361
3|izitende|549|219
3|izotsha|506|361
3|jaagbaan|517|302
3|jabavu|511|258
3|jacobs|528|325
3|jacobs|528|326
3|jamesons drift|524|278
3|jobs town|534|236
3|jokweni|482|324
3|jolwayo|504|277
3|joubertstroom|498|328
3|journeys end|573|270
3|jozini|566|223
3|ka mampungushe|513|333
3|kaffir drift|499|277
3|kakashill|458|350
3|kalbassie|493|249
3|kanzakene|497|314
3|karridene|523|334
3|keates drift|510|282
3|kelso|517|344
3|kelso beach|517|344
3|kempdale|473|351
3|kenilworth|450|346
3|kenville|529|320
3|keyelaer|487|325
3|kgwaripe|577|262
3|khandisa|559|282
3|khethani|475|280
3|khiphunyawo|536|218
3|khovothi|540|292
3|kildare|494|301
3|kildare|505|297
3|kilegethe|534|242
3|kings rest|529|325
3|kingsborough|523|332
3|kingscote|469|330
3|kingsley|511|244
3|kingsmead|529|322
3|kingston|462|330
3|klaarwater|521|325
3|klingenberg|509|266
3|klip river location|504|273
3|kliprivier|503|268
3|klipspruit|507|279
3|klonge|563|268
3|kloof|522|320
3|kokstad|472|351
3|koningskroon|539|264
3|korhaan hill|562|276
3|kortbegrip|539|273
3|kosi|595|200
3|kranskop|523|286
3|kromberg|517|287
3|krommedraai|510|304
3|kromvlei|520|287
3|kruisfontein|460|272
3|kruisfontein|474|345
3|kruisfontein|529|307
3|kuleka|560|278
3|kuludake|565|203
3|kunen|593|248
3|kunyana|497|347
3|kuzameni|495|354
3|kuze|493|351
3|kwa zuluvuka|565|258
3|kwabhidla|488|319
3|kwacebelele|501|324
3|kwacele|495|361
3|kwaceza|542|246
3|kwadabeka|525|319
3|kwadinabanye|565|207
3|kwadlamini|479|294
3|kwadonsa|515|333
3|kwadukuza|539|301
3|kwadukuza|538|302
3|kwadulela|499|312
3|kwaduma|555|249
3|kwadumenkungwini|547|220
3|kwadweshula|502|351
3|kwagamalakhe|505|362
3|kwagcwensa|525|303
3|kwagengeshe|495|322
3|kwagezubuso|500|315
3|kwagingindlovu|549|289
3|kwagqugouma|518|307
3|kwahlomendlini|493|361
3|kwaillophe|524|308
3|kwajobe|574|228
3|kwajobe|576|230
3|kwajozana|579|231
3|kwakhangela|528|324
3|kwaliba|541|218
3|kwalubisi|515|335
3|kwamaci|485|355
3|kwamadlala|508|354
3|kwamagoda|501|325
3|kwamagubane|526|300
3|kwamagwaza|540|272
3|kwamahlati|544|258
3|kwamakhutha|523|330
3|kwamandlakazi|554|247
3|kwamankonjane|480|296
3|kwamapeyana|525|305
3|kwamaqikizana|505|343
3|kwamaqokomela|525|306
3|kwamashu|527|318
3|kwamateni|552|247
3|kwamawanda|550|267
3|kwambonambi|567|271
3|kwambonia|586|221
3|kwamboto|495|353
3|kwamememe|550|238
3|kwamgwagwa|498|313
3|kwamjiji|587|216
3|kwamjiji|588|216
3|kwamkhiza|479|298
3|kwamkhize|480|297
3|kwamlamula|583|216
3|kwamlimisi|545|221
3|kwamncane|496|316
3|kwamntoqotho|501|313
3|kwamnyaisa|579|233
3|kwamnyandu|525|327
3|kwamphephethwa|486|322
3|kwampumuza|498|315
3|kwamshaya|567|264
3|kwamshiwa|495|356
3|kwamthole|568|253
3|kwamwema|525|311
3|kwandaba|482|293
3|kwandlovu|523|301
3|kwangcolosi|522|317
3|kwangendezi|520|322
3|kwangongoma|528|311
3|kwanguza|496|349
3|kwanibela|581|241
3|kwankomfe|547|219
3|kwankunswana|499|355
3|kwanobamba|496|281
3|kwanobhena|515|307
3|kwanompondo|570|249
3|kwanonhlanga|498|362
3|kwanonjinjikazi|569|208
3|kwantababomvu|533|230
3|kwanyana|496|367
3|kwanyawoshane|540|219
3|kwanyuswa|526|304
3|kwanyuswa|526|307
3|kwanzimakwe|501|369
3|kwapheshe|492|324
3|kwaqiko|511|335
3|kwarwayi|517|331
3|kwasandanezwe|493|324
3|kwasanti|498|349
3|kwashiya|580|228
3|kwashodlisa|557|282
3|kwashukela|572|215
3|kwasonto|587|217
3|kwasonto|587|218
3|kwathunzi|479|313
3|kwavimbindlela|516|335
3|kwayibusele|522|299
3|kwazamazama|574|209
3|kwazondela|544|259
3|kwazondi|523|265
3|kwezi|489|288
3|la lucia|530|318
3|la mercy|533|314
3|ladysmith|484|269
3|lamaci|486|354
3|lamontville|526|326
3|langeni|488|355
3|langgewacht|533|259
3|langhoek|499|222
3|langkrans|530|239
3|langley|485|268
3|lansdown|570|255
3|leisure crest|501|370
3|lenham|528|316
3|lennoxton|489|237
3|lidgetton|496|306
3|lilani|523|292
3|limehill|501|264
3|lindizwe|552|243
3|lindley|526|316
3|lions river|498|307
3|lockwood hall|501|335
3|lombardskop settlement|491|269
3|longlands|499|331
3|loss|522|251
3|lotus park|525|329
3|louisiana|509|357
3|louwsburg|539|229
3|lovat|496|352
3|lovodale|508|324
3|lower tugela|543|295
3|lucerne|519|284
3|lulwane|573|208
3|lundini|564|211
3|lusaka|522|323
3|luvisi|514|255
3|lynnfield park|509|316
3|mabaleni|532|275
3|mabibi|590|221
3|macambini|547|292
3|macekane|557|279
3|mackton|481|351
3|madadeni|494|236
3|madadeni f|494|237
3|madadeni section 3|494|236
3|madonela|574|219
3|magabeni|520|336
3|magabeni|517|253
3|magadini|493|319
3|magdalena|463|319
3|magidini|529|307
3|magode|520|261
3|magogo|521|265
3|magudu|551|227
3|mahashem|547|241
3|mahashini|547|241
3|mahlabatini|544|257
3|mahlombe|549|246
3|mahlone|527|228
3|mahlubeni|493|360
3|mahlutshini|478|295
3|mahlutshini|478|310
3|maidstone|533|310
3|maitland|477|308
3|majomela|548|240
3|majozini|565|225
3|makabeleni|522|282
3|makakatana|578|256
3|makhanyezi|534|275
3|makhowe|568|245
3|makhuluseni|525|310
3|makhuzeni|483|326
3|makhwelela|463|280
3|makhwezini|560|268
3|makuzeni|493|328
3|maloen|504|306
3|malukaze|524|328
3|malvern|525|324
3|mamfene|572|219
3|mancana|491|290
3|mandeni|543|294
3|mandlazini|566|277
3|mangengenene|547|220
3|mangeti|545|295
3|manguzi|591|205
3|mangwanteni|484|317
3|mangwenya|581|216
3|manor gardens|528|323
3|mansfield|495|299
3|manston|472|317
3|manyiseni|565|202
3|manzibomvu|582|229
3|manzibomvu|584|231
3|maphelana|579|263
3|maphophoma|552|248
3|maphungu|519|266
3|mapumulo|531|294
3|marburg|507|359
3|margate|506|364
3|margate retirement village|505|364
3|mariannhill|522|322
3|marina beach|503|367
3|mary gray|527|303
3|masabe|571|176
3|mashayilanga|477|327
3|massondale|531|236
3|matatiele|450|343
3|matshetshisa|498|344
3|mawozini|512|282
3|mayime|544|241
3|mayville|528|322
3|mbango|508|360
3|mbangweni|506|280
3|mbangweni|577|201
3|mbazwana|585|225
3|mbekakanye|548|220
3|mbiswe|530|269
3|mbodla|571|207
3|mbodleni|487|322
3|mbongolwane|535|285
3|mbonje|504|351
3|mboza|574|213
3|mchunu|500|264
3|mdimela|532|279
3|mdlelanto|519|295
3|meadownbrook|456|342
3|meer en see|568|278
3|melmoth|542|271
3|melville|511|356
3|melville|537|303
3|mengu|574|209
3|merebank|527|327
3|merewent|527|327
3|merrivale|501|309
3|merthley|511|289
3|messelfontein|524|249
3|mfabeni|544|251
3|mfolozi|570|267
3|mfongosi|570|218
3|mfulamhle|489|337
3|mfume|519|334
3|mfuyeni|559|267
3|mgayi|510|344
3|mgodi|484|313
3|mgoqozi|518|330
3|mgugu|515|331
3|mhlangana|504|280
3|mhlungwane|523|252
3|mid illovo|511|327
3|middle valley|460|331
3|millerton|513|325
3|mjindi|569|222
3|mkhandwini|554|267
3|mkhiweni|540|251
3|mkhomazana|480|316
3|mkhumbani|510|336
3|mkobeni|487|319
3|mkonjane|513|253
3|mkunya|507|334
3|mkuze|565|231
3|mlambangwenya|571|213
3|mngampondo|553|276
3|mngamude|556|236
3|mnqamukantaba|502|279
3|mnqobokazi|580|234
3|mobeni|526|327
3|moguntia|496|359
3|mondlo|518|246
3|montclair|527|325
3|montebello|521|306
3|monteseel|517|318
3|montford|523|325
3|monzi|575|265
3|mooi river|492|296
3|moorberg|480|290
3|moorleigh|483|287
3|morningside|529|321
3|morrison|507|352
3|mossdale|489|246
3|mount alida|505|295
3|mount charnwood|554|274
3|mount edgecombe|530|317
3|mount elias|519|300
3|mount elias|521|298
3|mount knoezen|454|350
3|mount moreland|531|314
3|mount ngwibi|531|238
3|mount saint bernard|506|284
3|mount vernon|526|324
3|mountain view|543|238
3|mountview|529|314
3|mpanza|512|283
3|mpenjati|503|367
3|mpesheya|493|342
3|mpeshu|512|353
3|mphesheya|493|342
3|mpkakathini|580|225
3|mpofana|512|283
3|mpofane|481|302
3|mpolweni|510|305
3|mpophomeni|499|311
3|mpukunyoni|568|260
3|mpumalanga|515|321
3|mpumulwane|481|327
3|mpumulwane|481|328
3|mpungamhlophe|537|257
3|mpunzi drift|495|364
3|mqatsheni|474|312
3|mseleni|584|219
3|mshayazafe|526|317
3|msholozi|517|328
3|msinsini|510|350
3|msinsini|511|348
3|mtandeni|530|299
3|mtojeni|564|214
3|mtuba ridge|570|263
3|mtubatuba|571|264
3|mtulwa|520|297
3|mtunzini|555|286
3|mtwalume|515|349
3|muden|506|286
3|munster|501|370
3|munyu|576|220
3|musgrave|528|322
3|mushane|532|297
3|mvelani|486|270
3|mvenyane|498|353
3|nadi|517|281
3|nagana|563|257
3|nagana|572|230
3|naidooville|520|337
3|namakazi|500|267
3|nantes|528|236
3|nazareth|488|336
3|nceceni|514|248
3|ncepheni|514|260
3|ncotshane|549|219
3|ncungu|548|243
3|ndabeni|565|203
3|ndabeni|567|220
3|ndatshana|513|250
3|ndlovini|496|354
3|ndodwane|559|271
3|ndonyane|505|338
3|ndumo|573|202
3|ndundula|547|275
3|ndwedwe|526|309
3|nellie valley|500|243
3|new england|508|312
3|new furrow|493|281
3|new garret|501|341
3|new germany|524|320
3|new guelderland|540|301
3|new hanover|511|302
3|new kingsmead|529|321
3|new rail|561|278
3|new river|524|313
3|new tendeka|523|235
3|newark|543|296
3|newcastle|490|237
3|newlands|527|320
3|newlands east|528|320
3|newlands west|527|319
3|newspaper|524|302
3|newstead|503|294
3|newtown inanda|526|317
3|ngagane|492|240
3|ngazini|565|219
3|ngilanyoni|513|332
3|ngobeni|534|233
3|ngotshe|538|225
3|ngqolo|483|355
3|ngudwini|487|323
3|nguka|486|311
3|ngutweni|537|290
3|ngwabe|553|253
3|ngwangwana|475|327
3|ngwelezana|559|278
3|ngwelezane|558|278
3|ngwenda|503|346
3|nhlabamkhosi|488|312
3|nhlalwani|495|347
3|nhlambeni|578|213
3|nhlangwini|495|352
3|nhlanza|488|359
3|nhlazatshe|537|254
3|njamhlophe|482|356
3|njampela|553|245
3|njunga|479|344
3|nkande|514|246
3|nkandla|531|272
3|nkangala|480|312
3|nkaphane|539|258
3|nkaseni|498|278
3|nkelabantwana|485|319
3|nkifa farm|479|320
3|nkivane|525|300
3|nkiya|565|266
3|nkongolwane|530|234
3|nkonjane|571|253
3|nkonjeni|543|256
3|nkothweni|479|313
3|nkronze|486|328
3|nkumba|487|318
3|nkunzempunga|544|290
3|nkwali|521|333
3|nkwalini|547|276
3|nkwambane|569|207
3|nkwambosi|571|212
3|nkwezela|485|323
3|nocomboshe|514|274
3|nolangeni|471|354
3|nombengeza|488|358
3|nondabuya|569|219
3|nondweni|522|254
3|nongoma|551|243
3|nongoma|564|246
3|nontshingo|568|278
3|noodsberg|519|303
3|nooitgedacht|478|268
3|nophethu|521|282
3|normandien|484|246
3|north beach|529|322
3|northcroft|528|316
3|northdale|506|311
3|northern drakensburg|456|274
3|nositha|504|362
3|nottingham road|492|302
3|nozandla|550|284
3|nqabeni|493|359
3|nqulwane|552|260
3|nqunyaneni|549|252
3|nqutu|516|255
3|nsimbini|478|326
3|nsingweni|551|286
3|nsuze|526|303
3|ntaba|504|343
3|ntabamhlope|478|292
3|ntabankulu|549|259
3|ntabayengwe|568|210
3|ntabayezulu|563|238
3|ntabazwe|508|348
3|ntapuka|527|310
3|ntilingwe|548|259
3|ntiwa|565|274
3|ntola|459|353
3|ntshishini|487|311
3|ntsikeni|477|334
3|ntunjambili|526|285
3|ntuthunga|562|265
3|ntuzuma|526|318
3|nyalazi river|575|255
3|nyanyadu|502|246
3|nyembi|528|236
3|nzalabantu|570|276
3|nzinga|481|309
3|nzinga|484|312
3|oakhurst|528|236
3|oaklands|491|324
3|oakover|508|291
3|oatlands|468|351
3|oatlands|504|363
3|obanjeni|553|285
3|obesa|560|273
3|ocean drive in|533|312
3|ocean view|518|343
3|ocean view|543|298
3|ocean view|529|325
3|odidini|516|329
3|odidini|517|330
3|odlameni|516|310
3|ogagwini|515|330
3|ogedleni|559|234
3|ogodlwayo|543|219
3|ogonothini|527|306
3|ohlalwini|568|221
3|ohlelo|529|266
3|ohubandaba|556|279
3|okhukho|552|256
3|oliphants hoek|520|282
3|oliviershoek|462|275
3|ongoye|555|283
3|onvergenoeg|522|259
3|opati|505|286
3|ophansi|574|229
3|ophondweni|567|217
3|oqhumu|460|280
3|oribi gorge|502|357
3|osizweni|496|238
3|oslo beach|508|360
3|othulini|511|281
3|otimati|533|294
3|ottawa|529|315
3|otterburn|478|293
3|ouderdom|550|218
3|overdene estate|548|288
3|overport|528|322
3|oyemeni|552|280
3|ozwatini|523|304
3|paddafontein|505|261
3|paddock|502|359
3|painsacre|475|306
3|palm beach|502|369
3|pampa|503|337
3|panorama|560|277
3|park hill|529|320
3|park rynie|519|342
3|paspalum|454|349
3|pateni|497|326
3|patwas|499|362
3|paulpietersburg|522|223
3|peace town|483|265
3|pelham|506|313
3|pennington|517|344
3|pension farm|561|274
3|pevensey place|477|319
3|phapheni|571|216
3|phelandaba|584|208
3|phoenix|528|316
3|phoenix park|486|354
3|pholela|523|276
3|piensrand|522|223
3|pietermaritzburg|506|313
3|pine cleugh|467|354
3|pinelands|523|322
3|pinetown|524|321
3|pisgah|488|357
3|plessislaer|505|314
3|point|530|323
3|polela|484|321
3|polela|487|319
3|pongola|550|221
3|port durnford|558|284
3|port edward|500|372
3|port shepstone|509|359
3|portobello|502|370
3|portobello beach|502|370
3|powers court|514|329
3|prestondale|531|317
3|proclamation|512|298
3|prospect|529|320
3|prospecton|526|328
3|pulunjani|508|346
3|punayi|506|344
3|puntans hill|528|321
3|qiniselani manyuswa|518|316
3|qonggo|551|248
3|qudeni|523|271
3|queensburgh|525|324
3|qwebela|489|357
3|radley|500|345
3|ragbubee|529|313
3|raisethorpe|507|310
3|ramsgate|489|247
3|ramsgate|505|365
3|randalhurst|534|270
3|randgate|572|263
3|ranger|579|255
3|ranger|580|251
3|rayonne|498|294
3|reamour|508|255
3|red hill|529|319
3|redfern|528|317
3|redlands|483|352
3|regina|519|287
3|reservoir hills|526|321
3|retreat|476|315
3|reunion|526|327
3|rev estates|485|301
3|richards bay|565|279
3|richmond|502|323
3|richmond|526|318
3|rietfontein|465|351
3|rietrivier|529|315
3|rietvlei|502|295
3|risecliff|523|325
3|river view|556|277
3|river view|571|264
3|riversdale|465|331
3|riversdale|531|239
3|riverside|529|321
3|riversmeet|530|265
3|rooidrif|532|254
3|rookdale|465|276
3|roosboom|482|273
3|rorkes drift|512|261
3|roseneath|519|337
3|roseville|478|278
3|rossburgh|527|325
3|rustfontein|467|348
3|rydalvale|528|317
3|saint alban|551|242
3|saint andrews|544|295
3|saint annes college|503|310
3|saint augustines|513|258
3|saint elmo|503|330
3|saint faiths|499|350
3|saint isidore|496|335
3|saint james|512|254
3|saint johns|514|251
3|saint lucia|579|262
3|saint matthews|514|244
3|saint michaels on sea|507|362
3|saint mirlarm|505|334
3|saint pauls|517|250
3|saint pauls|549|275
3|saint thomas|513|256
3|saint winifreds beach|523|332
3|salisbury island|529|324
3|salpine|572|269
3|salt rock|537|308
3|salvation|543|237
3|samungu|532|290
3|sand river valley|476|266
3|sandlaer|531|235
3|sangoyana|557|265
3|sani pass|472|315
3|sanikidge|533|303
3|sanlameer|503|367
3|sarabub|565|233
3|sarsden estate|493|306
3|sawongo|486|311
3|saxony|542|272
3|schoongezicht|562|276
3|schroeders|512|303
3|scotston|473|320
3|scottburgh|519|340
3|scottburgh south|519|341
3|scottsville|507|313
3|sea park|510|357
3|sea view|500|371
3|sea view|527|325
3|seafield|508|357
3|seaforth|495|327
3|sebensa|475|325
3|selection beach|532|315
3|sevenoaks|514|296
3|sewefontein|531|233
3|sezela|517|345
3|shakaland|545|279
3|shakas rock|536|309
3|shakaskraal|536|306
3|shakaville|539|301
3|shallcross|524|324
3|shambles|459|274
3|shayamoya|482|292
3|sheffield beach|537|307
3|shelly beach|507|362
3|shemula|572|209
3|sherwood|527|322
3|shiyabantu|485|312
3|shooters hill|504|305
3|sibhudeni|535|278
3|sidinsi|556|244
3|sigedleni|528|299
3|sihangwane|579|207
3|sihlenga|581|209
3|silutshana|521|262
3|silverton|513|322
3|simozomeni|500|325
3|sinathingi|502|315
3|siphahleni|488|322
3|siphangeni|483|340
3|sitebe|543|292
3|sithunjwana|486|314
3|sitofela|481|313
3|situndu|522|324
3|sivivaneni|566|251
3|siweni|569|210
3|siyakhathala|520|250
3|sizabantu|557|240
3|slaters|483|355
3|slates drift|502|238
3|sobabili|482|290
3|sobamdlovu|561|281
3|sobantu|508|312
3|soberton|532|302
3|sobonakhona|515|324
3|solomon linda|508|269
3|somerset|573|243
3|somkele|568|259
3|somshoek|500|268
3|south beach|529|323
3|southbroom|504|366
3|southport|510|357
3|sovane|557|232
3|sparks|527|322
3|spesbona|541|273
3|spinnies|524|273
3|spitskop|474|343
3|spitzkop|501|301
3|springbok laagte|500|240
3|springfield|478|289
3|springfield|528|321
3|springfield flats|528|321
3|st wendolins ridge|522|323
3|staffords post|483|350
3|steadmore|476|313
3|steilrand|537|238
3|stendal|496|278
3|ston|527|301
3|strathmore park|500|254
3|strathroy|452|352
3|strydfontein|460|348
3|sun valley farm|485|322
3|sundrift|486|359
3|sundumbili|542|293
3|sunford|528|316
3|sungulwane|572|238
3|sunkelsdrif|517|218
3|sunnyside|484|318
3|sunwich port|511|356
3|surats|511|314
3|surreyvale|529|249
3|sutherland|485|351
3|swartberg|469|338
3|swarthoogte|535|266
3|swayimana|516|308
3|sweet waters|502|312
3|sweetwaters|481|288
3|swelela|574|236
3|swidi|523|303
3|sydenham|528|322
3|tafamasi|523|310
3|talavera|505|299
3|taleni|481|357
3|tandanani|530|269
3|taylors|498|315
3|telgte|464|338
3|thandisizwe|508|309
3|the cedars|515|338
3|the grove|496|294
3|the ranch|524|281
3|the rest|506|327
3|the ridge|477|308
3|the rockeries|492|315
3|the village|568|279
3|thembalethu|565|231
3|thembalihle|492|240
3|thembeni|487|320
3|thembeni|537|258
3|thendele|481|303
3|thengani|588|206
3|thombothi|572|213
3|thonsini|474|327
3|thorndale|498|357
3|thornham|475|350
3|thornville|506|318
3|thornville|510|316
3|thornwood|521|323
3|thrings post|534|296
3|thulini lwezulu|509|281
3|thundeza|500|369
3|thurlough|507|326
3|tinley manor|538|306
3|tongaat|532|311
3|tongaat beach|534|313
3|tonjeni|497|355
3|trado|517|244
3|trafalgar|503|368
3|treasure beach|528|326
3|trenance manor|528|315
3|trenance park|528|314
3|trewirgie|499|319
3|trust feed|512|304
3|tshelimnyama|521|322
3|tshongwe|577|223
3|tugela|543|295
3|tugela|529|283
3|tugela estates|498|278
3|tugela ferry|508|277
3|tugela location|514|279
3|tugela mouth|546|297
3|turton|514|350
3|twin streams|471|309
3|ubambulos|493|350
3|ubango|508|359
3|ubombo|567|229
3|ucc informal|537|303
3|uithoek|545|228
3|uitsien|496|290
3|uitval|501|266
3|uitzicht|531|235
3|ulundi|543|260
3|umbilo|527|324
3|umbumbulu|517|328
3|umfolozi|570|267
3|umgababa|522|335
3|umgeni dam|514|312
3|umgeni park|529|321
3|umgwemphisi sp|516|338
3|umhali|536|307
3|umhlali|536|308
3|umhlanga|531|317
3|umhlanga rocks suburb|531|318
3|umhlatuzi valley|562|279
3|umkhomazi|523|307
3|umkhumbikazana|580|227
3|umkomanzi|513|323
3|umlaasweg|510|318
3|umlazi e|524|326
3|umlazi g section|524|326
3|umlazi j|522|327
3|umlazi l|523|327
3|umlazi m|523|327
3|umlazi u|524|328
3|umpumulo|530|293
3|umtentweni|509|358
3|umvoti|519|294
3|umvoti location|525|298
3|umvoti mouth|540|304
3|umyozene|531|296
3|umzimbete|560|280
3|umzumbe|512|354
3|underberg|474|320
3|upper tongaat|529|305
3|utrecht|504|232
3|uvongo beach|507|363
3|vaalbank|530|235
3|vaalkop|499|266
3|van rooyen|505|251
3|van tonders pass|502|262
3|vants drift|510|256
3|veldenvlei|566|277
3|verdriet|498|246
3|vergelee|573|252
3|verulam|530|314
3|victoria|510|347
3|villa maria|513|311
3|vlakfontein|534|246
3|vlaklaagte|533|238
3|vongonzana|511|339
3|vryheid|521|237
3|vryheid oos|523|237
3|vulamahlo|561|268
3|vulandondo|483|265
3|vumankala|522|251
3|vuna|519|259
3|waay hoek|496|268
3|waldheim|511|266
3|warmbaths|523|227
3|warmbaths|540|247
3|warner beach|523|332
3|wartburg|513|305
3|wasbank|496|259
3|water fall|469|345
3|waterfall|483|327
3|waterfall|530|304
3|watersmee|483|263
3|waterval|502|238
3|waverley|517|234
3|weathercote|489|333
3|weenen|495|281
3|welbedacht|522|326
3|welgevonden|536|245
3|welkom|538|267
3|wembesi|484|290
3|wentworth|528|325
3|westbrook|534|312
3|westcliff|524|325
3|westmead|522|321
3|weston|493|296
3|westridge|527|323
3|westville|526|321
3|wewe|533|310
3|weza|483|353
3|widenham|521|338
3|wiggins|526|323
3|wilderness|541|276
3|willowgrange|490|290
3|wincanton|511|342
3|windside|481|303
3|windy|490|294
3|windy hill|512|308
3|winklespruit|523|333
3|winston park|520|320
3|winters|491|322
3|winterton|476|280
3|witvoloos|542|261
3|wolwefontein|472|287
3|wombane|547|285
3|woodhurst|525|325
3|woodlands|527|326
3|woodleigh|513|264
3|wycliffe|500|330
3|xamini|490|359
3|xamuxolo|498|314
3|xosheyakhe|485|320
3|yarrow|503|301
3|yengweni|579|232
3|york|510|301
3|zamokwake|564|246
3|zeekogat|508|306
3|zihlakenpele|558|240
3|zimbali|535|310
3|zinkwazi beach|544|299
3|zuma|495|347
3|zunckels|471|282
3|zungwini|522|231
3|zwartmodderfontein|452|346
3|zwelisha|459|274
4|abbotspoort|424|60
4|abrasive|471|47
4|acornhoek|532|106
4|addney|455|49
4|adriaanshoop|379|115
4|agincourt|537|116
4|allandale a|538|111
4|allandale b|539|111
4|alldays|460|27
4|alverton|506|106
4|amanda|529|105
4|amandelbult|395|116
4|amatava|461|88
4|amosa|507|101
4|angledale|525|103
4|annadale|472|77
4|apel|483|99
4|athol|541|112
4|atoom|431|105
4|babirwa|442|59
4|bafaladi|476|124
4|bakenberg|448|77
4|bakoni|477|125
4|baltimore|436|52
4|bandelierkop|485|54
4|bangalong|427|61
4|bankuna|503|80
4|barokgoga bakopa|474|125
4|bashasha|512|31
4|basterspad|443|78
4|bayisonto|532|114
4|beaconsfield|497|39
4|beauty|416|51
4|beginplaas|447|116
4|begwa|521|32
4|behoudeniskloof|434|92
4|bela bela|431|119
4|bela bela|431|118
4|belfast|541|121
4|bend|517|54
4|bergnek|468|90
4|besonderheid|459|107
4|besonderheid|460|106
4|bloedrivier|470|75
4|bloemhof|459|86
4|blood river|470|75
4|blouberg|456|47
4|blouhak|472|52
4|bobbejaanstert|414|119
4|bobirwa|458|54
4|bochum|461|53
4|bodi|454|51
4|bokpoortlaagte|463|106
4|bolahlakgomo|468|100
4|bolopa|480|93
4|bonyani|495|28
4|boratapelo|456|70
4|borwalathoto|446|44
4|boschplaats|477|99
4|bosrand|498|16
4|bossche diesch|416|50
4|botlokwe|455|57
4|botswana|511|96
4|botswana|512|94
4|botudi|506|67
4|boyne|485|80
4|bracondale|448|97
4|brakspruit|472|61
4|breedpan|389|87
4|broadlands|472|86
4|broedersdraai|490|81
4|brownridge|424|121
4|buffelsdrif|439|131
4|buffelshoek|533|109
4|bulge river|409|87
4|bultongfontein|456|82
4|buysdorp|470|44
4|byldrift|474|104
4|calcutta|537|124
4|cato smuts|504|22
4|chavani 3|499|49
4|chiefs kraal|498|36
4|clare|539|108
4|codrington|432|125
4|cornelia|460|73
4|cornelia|461|71
4|cortenburg|544|108
4|craighouse|505|40
4|creag roy|490|75
4|culvet|498|40
4|cunning moor|537|119
4|dalmada|476|77
4|dan|502|78
4|daviesville|492|58
4|de droom|473|48
4|de hoop|502|49
4|dendron|468|56
4|derdegelid|500|108
4|deugdvlei|480|112
4|dibeng|454|73
4|die onderste|480|59
4|diepgelegen|491|76
4|dikgalaopeng|473|122
4|dikgale|484|70
4|dikgale|484|72
4|dikgaleslokasie|484|71
4|dinakane|444|75
4|dindela|482|126
4|dingapong|514|97
4|dingleydale|534|111
4|diphitshi|446|71
4|diphuti|516|97
4|diretsaneng|443|69
4|ditatsu|458|53
4|ditenteng|465|69
4|dithabaneng|453|47
4|dithabaneng|477|97
4|dithabaneng|500|101
4|dithupaneng|481|85
4|doornfontein|403|118
4|doornfontein|459|96
4|doornhoek|473|92
4|doringboom|493|59
4|dorsland|452|75
4|driekop|498|106
4|droogte|469|103
4|dryfsand|428|93
4|duiwelskloof|497|70
4|dumeri|516|59
4|duplex|504|72
4|dwaalboom|378|112
4|dwarsfontein|386|110
4|dwarsloop|532|115
4|dwarsrivier|483|60
4|dzarani|498|36
4|dzindi|507|42
4|dzwerani|508|44
4|eckstein|445|81
4|eersbewoond|434|116
4|eerste geluk|472|105
4|eerstegoud|469|82
4|eglington|539|110
4|eisleben|487|62
4|elandsbosch|438|93
4|elandskraal|471|112
4|elim|494|48
4|elsteg|487|42
4|enkelbosch|473|76
4|esaurinca|450|39
4|fatima mission|464|55
4|finale|518|96
4|fochabers|513|100
4|fondwe|501|38
4|fort edward|493|49
4|fripp|490|33
4|fritchley|459|39
4|ga chokoe|443|63
4|ga dikgale|457|57
4|ga dikgale|485|72
4|ga dukakgomo|444|67
4|ga hlahla|471|68
4|ga hlako|440|61
4|ga hlako|445|59
4|ga ishe|502|99
4|ga keetse|459|57
4|ga kgapane|500|68
4|ga kgare|462|58
4|ga kgole|486|77
4|ga kgorosi|460|71
4|ga kgubudi|454|86
4|ga kgwete|495|99
4|ga kibi|458|44
4|ga kobe|452|48
4|ga kobo|469|68
4|ga kololo|483|75
4|ga kolopo|463|61
4|ga komape|467|72
4|ga lamola|455|61
4|ga lamola|464|66
4|ga lebelo|445|67
4|ga lepadima|456|65
4|ga letswalo|453|58
4|ga letwaba|454|86
4|ga mabeba|457|54
4|ga mabelebele|457|37
4|ga mabitsela|459|63
4|ga mabitsela|468|69
4|ga mabotha|458|55
4|ga mabotsa|469|71
4|ga mabotsa|469|74
4|ga mabotsa|502|102
4|ga mabuela|449|80
4|ga mabusela|451|77
4|ga madiba|462|77
4|ga madiba|482|123
4|ga madisaleolo|472|99
4|ga maditsa|507|100
4|ga madulathoka|480|42
4|ga maela|448|36
4|ga maeleletja|427|59
4|ga mafate|496|113
4|ga mafefe|496|91
4|ga magatu|481|120
4|ga mahlokwane|496|104
4|ga mahwai|454|63
4|ga maidula|486|75
4|ga maila|487|108
4|ga maila|492|108
4|ga maja|474|89
4|ga maja|476|88
4|ga makanye|484|81
4|ga makgatle|478|122
4|ga makgoba|485|92
4|ga makgobathe|488|76
4|ga makharankana|472|118
4|ga makhwae|494|104
4|ga makibelo|471|68
4|ga makoena|449|73
4|ga makofane|500|102
4|ga malaka|488|117
4|ga malapile|446|72
4|ga malebana|453|80
4|ga malegase|474|103
4|ga malepe|502|100
4|ga maloka|452|79
4|ga malokela|454|47
4|ga maloma|492|113
4|ga malope|444|71
4|ga mamadila|464|74
4|ga mamatlhola|509|92
4|ga mametsa|512|98
4|ga mamohwibidu|455|47
4|ga mamoleka|447|45
4|ga mamolele|459|52
4|ga mampa|495|87
4|ga mamphahlane|496|107
4|ga mampote|455|46
4|ga manapane|495|115
4|ga mangou|459|78
4|ga mankgodi|446|47
4|ga mankgodi|456|59
4|ga mankoeng|483|77
4|ga mankopane|487|101
4|ga manthata|460|56
4|ga manthata|461|57
4|ga mantlhodi|458|61
4|ga maotole|528|107
4|ga mapangula|463|76
4|ga mapela|451|83
4|ga mapela|452|84
4|ga mapela|455|82
4|ga maphoto|455|39
4|ga maphoto|483|75
4|ga maribana|463|62
4|ga marishane|483|112
4|ga maroga|497|104
4|ga masalane|460|51
4|ga masamothane|502|109
4|ga masehlong|460|61
4|ga masekwa|454|57
4|ga maselela|458|54
4|ga masenya|452|82
4|ga mashabela|481|109
4|ga mashelane|478|110
4|ga mashishi|496|101
4|ga mashishimale|527|81
4|ga masiane|450|65
4|ga masisimale|528|82
4|ga masukulale|476|111
4|ga matabanyane|469|69
4|ga mathabatha|486|91
4|ga mathapo|450|62
4|ga mathekga|442|67
4|ga mathiba|478|86
4|ga mathipa|497|104
4|ga mathule|491|53
4|ga matipane|505|64
4|ga matlala|477|118
4|ga matlala|478|120
4|ga matlapa|460|81
4|ga matloponya|481|123
4|ga matokomane|506|103
4|ga matshele|474|94
4|ga matsi|487|102
4|ga mmabasotho|462|66
4|ga mmamogolo|502|95
4|ga mmamogwasa|468|99
4|ga mmatemana|457|50
4|ga mmathongwana|456|67
4|ga modikana|463|67
4|ga modipana|451|79
4|ga modjadji|505|67
4|ga modjadji|508|62
4|ga mogano|483|84
4|ga mogashoa|492|115
4|ga mogoboya|499|82
4|ga mohlabe|507|92
4|ga mokaba|454|84
4|ga mokalapa|482|105
4|ga mokgehle|463|56
4|ga mokgokong|468|75
4|ga mokgopo|484|72
4|ga mokobodi|456|65
4|ga mokopane|455|53
4|ga mokwane|485|79
4|ga mokwele|462|55
4|ga molapo|471|103
4|ga moleele|460|54
4|ga molekana|454|81
4|ga molekwa|443|73
4|ga molema|492|54
4|ga molepo|481|81
4|ga molepo|485|84
4|ga molepo|486|83
4|ga moloi|486|116
4|ga monare|440|65
4|ga monene|444|72
4|ga mongatane|493|102
4|ga monlala|493|112
4|ga monyebodi|447|52
4|ga monyeki|425|63
4|ga moretsele|489|114
4|ga moropa|464|59
4|ga mosidi|442|78
4|ga mosoge|450|80
4|ga mothapo|482|77
4|ga mothapo|483|80
4|ga mothiba|479|76
4|ga mothiba|480|76
4|ga motlakgomo|458|60
4|ga motlana|443|81
4|ga motodi|504|105
4|ga motshana|503|102
4|ga motshemi|456|49
4|ga motshemi|456|50
4|ga moyaga|457|40
4|ga musi|438|64
4|ga ngwepe|454|55
4|ga ngwetsana|462|69
4|ga nkidikitlana|442|64
4|ga nkwana|485|99
4|ga nkwana|516|102
4|ga nonyane|459|66
4|ga ntshireletsa|451|51
4|ga ntsoko|453|56
4|ga pamadz|481|123
4|ga papo|486|75
4|ga phago|463|64
4|ga phagodi|462|62
4|ga phahla|483|111
4|ga phaka|456|68
4|ga phasha|483|59
4|ga phaswana|472|102
4|ga phaudi|462|62
4|ga phetla|486|122
4|ga podile|499|102
4|ga poopedi|463|55
4|ga radingwana|487|105
4|ga raditshaba|451|34
4|ga rakgwatha|469|97
4|ga rakwele|452|35
4|ga ralenkwane|445|75
4|ga ramakara|459|71
4|ga ramela|452|63
4|ga rametlwane|462|67
4|ga rammu|450|78
4|ga rammutla|445|46
4|ga rammutla|458|51
4|ga ramokadi kadi|458|69
4|ga ramokgopa|486|60
4|ga ramongwana|471|70
4|ga ramoshwane|460|67
4|ga ramotlokana|460|64
4|ga ramphere|483|83
4|ga rampuru|460|69
4|ga rankhuwa|465|66
4|ga rantlakane|443|79
4|ga rapadi|439|65
4|ga raphokola|447|36
4|ga rawesi|449|58
4|ga riba|500|105
4|ga rummutla|459|50
4|ga sako|462|58
4|ga sebotse|456|63
4|ga sefoka|482|105
4|ga sekhukhune|487|100
4|ga sekhukhune|493|113
4|ga sekororo|507|91
4|ga selala|497|102
4|ga seleka|417|50
4|ga semenya|471|69
4|ga seopela|492|112
4|ga setshaba|461|71
4|ga shopeyana|494|114
4|ga taueatswala|440|60
4|ga tefu|459|51
4|ga thaba|479|87
4|ga tibu|461|57
4|ga tisana|484|111
4|ga tshaba|452|80
4|ga tshabalala|457|47
4|ga tshipana|455|65
4|ga tshwene|475|91
4|ga tshwene|479|86
4|ga wannankaya|491|94
4|gaandrik|506|25
4|gaataan|474|108
4|gamankgodi|456|60
4|gamarishane|483|112
4|gandlanani|509|55
4|ganspoort|489|91
4|gara hupula|479|115
4|garside|502|29
4|gasekhaolelo|456|80
4|gaulu|524|54
4|gemsbokfontein|439|98
4|georgenholtz|514|33
4|gertrudsburg|485|46
4|gidjana|524|42
4|giyani|518|54
4|giyani a|518|54
4|giyani e|517|53
4|gladdeklipkop|474|88
4|glenshiel|491|79
4|glentig|436|100
4|gluckauff|496|73
4|goedgedacht|430|94
4|golders green|447|92
4|good hope|486|83
4|gopeng|482|121
4|gordon|499|39
4|gordonia estates|498|25
4|goru|478|118
4|gouldville|509|36
4|gowe|498|107
4|grass valley|468|110
4|gravelotte|514|80
4|gregory|454|26
4|groblersbrug|418|41
4|groenvlei|402|93
4|groesbeek|436|77
4|groothoek|468|53
4|grootpan|450|31
4|gwalali|539|16
4|gwarriehoek|402|112
4|ha folovhodwe|507|24
4|ha funyufunyu|496|37
4|ha lambani|522|30
4|ha madala|502|35
4|ha madodonga|481|45
4|ha magau|487|47
4|ha magoro|504|53
4|ha mamuhoyi|497|36
4|ha manavhela|478|44
4|ha mantsha|484|44
4|ha matsheketsheke|507|30
4|ha matsika|517|35
4|ha mavhunga|496|38
4|ha mubua|483|45
4|ha rabali|496|36
4|ha radali|508|37
4|ha ramahantsha|484|45
4|haenertsburg|490|80
4|hamakuya|522|26
4|hananwa|454|45
4|hanglip|448|91
4|haningfontein|430|101
4|hans masibislokasie|450|81
4|hans se kaalte|433|101
4|happy rest|483|42
4|hardekraaltjie|392|63
4|harmonie|452|74
4|harmony|487|45
4|harmony|488|46
4|hartbeesbult|399|102
4|hartbeestfontein|411|102
4|hartebeesfontein|423|105
4|hartebeespoort|423|103
4|hekpoort|491|73
4|helene franz|460|53
4|hendrik bakenberg masibislokasie|449|77
4|hildreth ridge|507|59
4|hlanganani|501|49
4|hlogotlou|483|125
4|hlophekane|519|54
4|hluvukani|540|109
4|hoedspruit|526|97
4|honingvley|398|95
4|hoog en droog|486|83
4|hoogedoorns|451|85
4|hoogstepunt|435|94
4|hoopdal|402|94
4|hospital park|473|78
4|houtbosdorp|489|75
4|houtrivier|476|45
4|humulani|531|77
4|hundzukani|543|120
4|hwelereng|473|97
4|hwelesangeng|479|93
4|hwibi|453|68
4|ireagh|540|117
4|ironstone|492|118
4|ivydale|472|80
4|jack|488|77
4|jameyana|533|107
4|jane furse|488|113
4|janseput|435|64
4|josephine|517|78
4|jouberts kroon|492|76
4|julesburg|504|85
4|jungaan|493|27
4|jupiter|457|77
4|justicia|543|118
4|ka bungeni|500|50
4|ka dinga|518|43
4|ka dzumeri|517|64
4|ka hasane|509|45
4|ka homu|520|55
4|ka madonsi|519|39
4|ka madzivi|501|49
4|ka mahonisi|515|43
4|ka mandlhakazi|505|71
4|ka mapapila|518|43
4|ka mapayeni|522|56
4|ka matiani|528|30
4|ka matsakeli|520|43
4|ka mavambe|515|41
4|ka mavundani|520|39
4|ka mbatlo|516|45
4|ka mchipise|519|42
4|ka mhinga|525|31
4|ka mininginisi|523|49
4|ka mininginisi|526|49
4|ka mphambo|516|45
4|ka mtititi|510|47
4|ka mudavula|512|47
4|ka mulaba|503|79
4|ka muswane|515|47
4|ka muswane|525|47
4|ka nghezimani|521|38
4|ka ngove|518|56
4|ka nkuri|512|52
4|ka nwamitwa|507|71
4|ka nyavani|520|37
4|ka phaphazela|512|43
4|ka shigamane|507|45
4|ka shigamane|508|45
4|ka sunduza|527|32
4|ka tsakani|543|110
4|ka tshituugulwani|515|45
4|ka xihlakati|524|68
4|ka xihosana|513|48
4|ka xikundu|522|34
4|ka xitlhelani|517|42
4|kaalvallei|434|96
4|kabeana|442|76
4|kafferboom|440|66
4|kalkbank|469|63
4|kalkfontein|443|123
4|kalkfontein|451|112
4|kanana|461|60
4|kandengeza|506|52
4|kapetseng|474|103
4|kauletsi|418|51
4|kawene|449|45
4|kgaphamadi|450|65
4|kgaphamadi|478|99
4|kgatalala|454|46
4|kgautswane|511|107
4|kgohlwane|469|74
4|kgokong|484|76
4|kgokonyane|451|56
4|kgomo kgomo|423|130
4|kgopeng|446|70
4|kgoponeng|500|99
4|kgopung|442|75
4|kgoroshi|466|69
4|kgotia|483|74
4|kgotlopong|510|105
4|khakhala|523|52
4|khakhanwa|514|42
4|khakhu|501|34
4|khalavha|503|38
4|khangela|505|81
4|khavhambe|523|27
4|khokhovela|538|108
4|khubvi|512|34
4|khureng|470|105
4|kiesel|391|81
4|kildare|540|118
4|kileneni ranch|443|113
4|klein dikgale|483|75
4|klein letaba|508|47
4|klein tshipise|516|22
4|klipfontein|451|99
4|klipspruit|474|116
4|knobel|461|67
4|knunda|497|39
4|koedoesrand|433|65
4|kokstad|420|48
4|koloti|467|71
4|komaneng|485|78
4|komatie|435|51
4|kome|479|112
4|kontante|424|131
4|koperspruit|438|23
4|koppie alleen|490|77
4|kostini|547|53
4|kransberg|404|100
4|kranskraal|487|47
4|kremetartpan|398|77
4|kromellenboog|506|101
4|kubjaname|511|94
4|kurulen|505|47
4|kuschke|469|79
4|kutamas location|480|44
4|kutumpa|453|47
4|kwadlaulale|480|125
4|kwamadibaneng|420|50
4|kwamatatani|504|50
4|kwaring|454|47
4|kwatshelamfake|419|52
4|la dinong|474|106
4|laaste hoop|480|82
4|laastepoort|364|109
4|laasteskof|457|87
4|laersdrift|487|138
4|lambani|524|31
4|lebaleng|484|122
4|leboeng|514|103
4|leboeng|516|103
4|lebowakgomo|474|95
4|lebu|447|45
4|ledingwe|495|95
4|leeupoort|411|120
4|leeuwfontein|471|123
4|leeuwkraal|482|59
4|lefanyane|451|68
4|legapane|496|112
4|legkraal|476|56
4|legobwe|490|92
4|legolaneng|479|122
4|legotlhong|462|59
4|lehau|437|125
4|lehlakong|488|121
4|lehlohlong|462|63
4|lekgwareng|495|94
4|lekgwareng|496|95
4|lekhureng|453|65
4|lekhureng|454|64
4|lekhuswaneng|477|96
4|lekiting|453|59
4|lekurung|479|98
4|lenkwane|442|71
4|lenting|475|100
4|lenyenye|502|81
4|leokaneng|457|63
4|lepelle|514|100
4|lephalale|411|68
4|lephong|539|111
4|lesetse|493|97
4|lesetsi|482|97
4|leshoane|484|77
4|leshoane|486|76
4|leswika|473|106
4|letaba|495|78
4|letaba|502|77
4|letaba estates|502|76
4|letlhokwaneng|483|96
4|letsitele|506|77
4|letswatla|446|42
4|levubu|503|45
4|levubu nedersetting|503|45
4|leydsdorp|511|82
4|lillydale|541|118
4|limburg|452|74
4|lincoln york|484|43
4|lindani|537|114
4|linton|477|16
4|locatie van chune|474|90
4|locatie van de knopneuzen|512|47
4|locatie van malietzie|467|71
4|locatie van mphatlele|480|96
4|locatie van ramagoep|486|62
4|locatie van tabaan|508|49
4|lomondo location|506|42
4|london|513|95
4|lonsdale|462|66
4|loodmyn|446|47
4|loopspruit|483|110
4|lorraine|508|91
4|louis trichardt|489|43
4|louis trichardt airforce base|482|47
4|louraine|487|42
4|lovemore|487|45
4|ludlow|538|110
4|luge|452|66
4|luheni|505|33
4|lukalo|522|32
4|lushof|488|47
4|luvhalani|491|37
4|luvhola|498|48
4|luxemburg|455|75
4|lwamondo|507|43
4|maahlashi|487|104
4|maake|501|84
4|maake|502|83
4|maakeslokasie|499|84
4|maandagshoek|495|107
4|maasstroom|436|31
4|mabiligwe|531|14
4|mabitseng|496|112
4|mabitsi|476|121
4|mabitsi|478|120
4|mabokotswane|483|99
4|mabotsha|503|104
4|mabuladihlare|444|77
4|mabuls location|486|77
4|mabyepelong|509|65
4|machichaans location|462|79
4|mackenzie|437|127
4|madabani|482|45
4|madaheni|482|44
4|madibeng|449|49
4|madibong|488|113
4|madietane|456|74
4|madiga|482|74
4|madiiba|456|88
4|madika|471|97
4|madilo|475|120
4|madimbo|523|12
4|madombidzha|486|46
4|madzingandevhe|507|41
4|mafatle|483|114
4|mafefeslokasie|495|90
4|mafsiagobaba|495|88
4|magagamatala|442|69
4|magapaneng|495|102
4|magatle|471|101
4|magoebaskloof|492|77
4|magogotiou|480|114
4|magolapong|484|113
4|magovani|528|24
4|magukubjane|486|123
4|magwaneng|480|98
4|mahlangu|482|123
4|mahlarwe|507|81
4|mahlasi|508|104
4|mahlathi|526|55
4|mahlatjani|494|90
4|mahlatse|480|109
4|mahlwareng|449|58
4|mahubahuba|504|106
4|mahwelereng|456|88
4|mahwibitswane|467|70
4|majika|523|34
4|makadikwe|483|111
4|makapansgat|462|88
4|makatiane|482|86
4|makekeng|429|126
4|makekeng|443|80
4|makgake|493|100
4|makgari|451|39
4|makgaung|509|94
4|makgoba|512|105
4|makgodu|472|58
4|makgodu|472|59
4|makgodu|473|59
4|makgwadibeng|486|73
4|makgwareng|511|105
4|makhuva|527|65
4|makhwibiding|502|83
4|makonde|513|33
4|makopung|513|103
4|makpopeng|485|123
4|makubas location|526|68
4|makubu|500|100
4|makuleke|525|36
4|makuleni|501|34
4|makumbane|507|41
4|makurung|475|97
4|makurung|476|96
4|makushane location|530|80
4|makwarela|516|38
4|makweng|470|97
4|makweya|465|74
4|malagakwini|452|86
4|malamulele|516|40
4|malehlage|483|95
4|maleketla|503|69
4|malele|520|67
4|malematsa|502|66
4|malipsdrif|486|92
4|malokele|496|97
4|malokele|498|96
4|malokele|499|97
4|malokong|450|77
4|malope|476|106
4|mamaila|501|56
4|mamathola location|496|81
4|mamehlabe|455|64
4|mametjaslokasie|513|99
4|mamitwas location|506|71
4|mamitwaskop|510|71
4|mamokololo|508|69
4|mamosweu|479|99
4|mamotintane|482|77
4|mampana|480|106
4|mamphokgo|472|120
4|manaileng|467|99
4|manamane|507|43
4|manamela|464|70
4|manapsane|471|122
4|manawaneng|514|107
4|mandlakazi|505|71
4|mandlakzai|500|59
4|manganeng|491|110
4|mangata|482|60
4|mangondi|514|36
4|mankoeng|486|78
4|mankweng|482|77
4|mankweng unit e|483|78
4|manoge|480|95
4|manthata|449|51
4|mantheding|484|73
4|manthorwane|478|83
4|manthorwane|479|82
4|manyaka|497|102
4|manyanga|479|126
4|manyapje|463|78
4|manyeleti|544|110
4|maotsi|494|101
4|mapani|490|37
4|mapareng|502|104
4|mapatjakeng|471|100
4|mapela|450|80
4|maphopha|489|118
4|maphophe|525|34
4|mara|471|45
4|mara|479|46
4|marabastad|470|82
4|maraheki|406|105
4|maranikhwe|497|31
4|marapong|407|68
4|maratheng|478|125
4|mare|486|122
4|mareleng|480|123
4|maribie|486|74
4|maripathekong|485|83
4|maripi|535|112
4|marishane garden|484|112
4|mariveni|505|77
4|marken|434|65
4|marnitz|428|48
4|marobala|484|70
4|marogorogong|481|120
4|maropeng|487|95
4|marowe|466|62
4|marulaneng|445|76
4|marulaneng|475|101
4|marulaneng|489|110
4|masanteng|474|113
4|masehleng|507|99
4|maseki location|529|82
4|masekwameng|484|76
4|mashabela|481|109
4|mashapa|496|49
4|mashashane|461|80
4|mashishimale|528|82
4|mashisimali location|528|79
4|mashite|492|111
4|masikhwa|514|34
4|masisi|523|17
4|masite|482|95
4|masobohleng|468|68
4|masokis|518|64
4|matabatas location|487|91
4|mataias location|456|71
4|matangari|512|33
4|matavhela|511|28
4|matebeleng|447|71
4|mathabatha|488|91
4|mathapisa|480|112
4|mathateng|449|47
4|mathibela|468|95
4|matidza|513|59
4|matlabas|402|93
4|matlala|458|74
4|matlala|459|69
4|matlala ramosheba|460|125
4|matlale|490|108
4|matlametlong|382|115
4|matokslokasie|481|60
4|matome|471|94
4|matsepe|477|125
4|matshakatini|525|14
4|matshavhawe|496|40
4|matshira|459|47
4|matshiretsane|511|106
4|matshupe|495|114
4|matsila|502|49
4|matsitsilene|450|60
4|matsoane|479|110
4|maubane|430|134
4|mauluma|497|38
4|mavunde|519|29
4|mawa|512|64
4|mawoni|494|37
4|mbabat|534|105
4|mbhawula|516|55
4|mbokota|496|49
4|mdlazi|525|97
4|meadowbank|506|70
4|meetse|540|117
4|meetse a bophelo|508|92
4|megoring|484|79
4|mehlakong|486|74
4|mekgobane|456|72
4|mela|476|116
4|melanyi|508|51
4|melau|494|101
4|melkrivier|434|81
4|melkrivier|435|82
4|merensky|497|74
4|merinovlakte|430|123
4|merry pebble stream|536|114
4|metz|510|92
4|mhalamhala|555|76
4|mica|522|89
4|middelwater|500|58
4|mieliekloof|500|73
4|milaboni|500|36
4|mimosa|487|86
4|miohe|520|35
4|mirogoma|513|67
4|mispah|489|86
4|mission|470|61
4|mitxetweni|501|47
4|mmadigorong|466|67
4|mmafefe|496|90
4|mmahlogo|450|81
4|mmakala|447|60
4|mmakotse|472|96
4|mmalebogoslokasie|453|49
4|mmamati|470|99
4|mmamatlakala|441|81
4|mmankgaile|485|82
4|mmanopi|507|80
4|mmatladi|425|64
4|mmatseke|483|62
4|mmotwaneng|483|124
4|modimolle|435|111
4|modjadjes location|504|66
4|modjadji|505|67
4|modubeng|499|95
4|moebani|480|43
4|moepel|437|73
4|moepeng|477|94
4|moetagare|455|68
4|moetladimo|509|92
4|mogaba|511|103
4|mogaladi|476|114
4|mogalakwena|445|77
4|mogalakwenastroom|443|73
4|mogalatsana|472|112
4|mogales|479|105
4|moganyake|471|121
4|mogapeng|503|84
4|mogashoa|492|115
4|mogoboya|499|82
4|mogoboyaslokasie|499|81
4|mogologolo|472|104
4|mogoto|466|96
4|mogoto|467|96
4|moheme|424|118
4|mohlabas location|502|79
4|mohlahlareng|502|82
4|mohlajeng|460|59
4|mohlarutse|501|107
4|mohlotshi|475|115
4|mokerong|450|64
4|mokgoba|497|70
4|mokgorwane|498|108
4|mokopane|457|90
4|mokoropo|496|104
4|mokudung|449|57
4|mokumuru|457|52
4|mokurwanyane|424|60
4|mokwasele|502|67
4|mokwena|512|99
4|molapong|501|106
4|molautse|470|75
4|moleke|488|91
4|molemaslokasie|493|53
4|molepos location|482|84
4|moletlane|468|97
4|molsgat|479|94
4|molsgat|481|94
4|mongalo|454|47
4|mongatane|439|64
4|monotwane|461|77
4|monotwane|502|105
4|monsterlus|483|124
4|monte christo|489|77
4|monywaneng|465|67
4|monywaneng|485|78
4|mooiklip|483|101
4|mookgophong|446|103
4|moomane|478|115
4|mopane|487|25
4|mophamamona|456|48
4|mophamamona|456|49
4|morapaneng|494|100
4|morbeng|490|61
4|morebeng|490|61
4|moria|484|80
4|moripane|486|114
4|morotse|476|98
4|morotsi|450|47
4|morowe|466|62
4|moruji|505|68
4|mosehleng|453|61
4|mosetamong|480|97
4|moshate|486|76
4|moshira|496|96
4|mosira|447|67
4|mositone|454|43
4|mosuka|443|68
4|motantanyana|472|96
4|mothagale|450|56
4|motlamotshe|492|99
4|motlolo|499|103
4|motolong|481|96
4|motsane|500|94
4|motseleope|481|115
4|motserereng|473|100
4|motsetladi|489|118
4|motshele|491|68
4|motshitong|455|42
4|motswintswinyane|438|65
4|motutulong|500|108
4|mpapuli location|510|42
4|mphahlele 1|479|94
4|mphahlele 2|479|95
4|mphahlele 3|480|95
4|mphakane|482|62
4|mphakane 1|482|61
4|mphake|479|110
4|mphalong|485|74
4|mphanama|486|106
4|mphelelo|446|68
4|mpudulle|483|124
4|mtititi|525|45
4|muduluni|480|44
4|muhuyu|510|34
4|mukhomi|513|44
4|mukula|513|35
4|mukumbani|507|37
4|mulangaphuma|502|44
4|mulati|520|77
4|muledane|508|41
4|mulenzhe|512|45
4|mulenzheslokasie|512|42
4|munywini|528|58
4|munywini|531|62
4|muraleni|481|43
4|murchison|517|78
4|murchison|433|65
4|musekwa|495|32
4|musina|494|14
4|musina nancefield|493|14
4|musunda|525|22
4|musunda|525|24
4|mutale|524|19
4|muthambi|513|33
4|muthati|525|31
4|mutshavhawe|508|33
4|muungadi|477|44
4|mvelaphanda|507|44
4|naboomfontein|451|97
4|naboomkoppies|505|105
4|nakana|485|103
4|nalatsi|529|57
4|naledi|459|75
4|naledi|462|54
4|namakgale|529|79
4|namakgale a|529|80
4|naphuno|510|95
4|natal house|511|36
4|natalie|499|32
4|ndambo|480|124
4|ndindani|527|57
4|ndlelani|542|110
4|neanderthal|463|61
4|nebo|484|119
4|nebo|487|42
4|nemba|477|124
4|net recht|488|69
4|new forest a|532|113
4|new pietersburg|472|77
4|newington|538|116
4|ngkoane|486|94
4|ngobi|519|55
4|ngwanallela|454|62
4|ngwaritsi|486|121
4|ngwelemong|477|122
4|nhlarweni|534|72
4|ninlo|487|42
4|njonjela|540|119
4|nkadimeng|477|125
4|nkambako|509|71
4|nkomo|520|58
4|nkowakowa|503|78
4|nkwe|447|58
4|nlaniki|511|58
4|nngwekhulu|508|48
4|nokayamatlala|457|70
4|nokaymatlala|457|74
4|non pareil|477|77
4|nong|441|65
4|nonono|453|57
4|northam|394|122
4|northern flats|456|100
4|noute|466|75
4|nsama|521|52
4|nshawu|545|66
4|nthabalala|492|50
4|nthabiseng|489|61
4|ntsapung|511|105
4|ntsima|457|57
4|ntsintsing|449|63
4|nwamitwa|507|71
4|nzhelele|499|37
4|ofcolaco|506|86
4|okkerneutboom|532|107
4|olifantshoek|502|55
4|olyfberg|491|73
4|ons hoop|410|64
4|onverwacht|409|69
4|oochock|511|67
4|oporto|479|28
4|orinoco|531|114
4|ottensville|474|114
4|ouklip|424|111
4|overyssel|426|68
4|paardensoek|474|121
4|pafuri|539|18
4|palala|439|93
4|palmaryville|508|40
4|palmgrove|499|14
4|palmietfontein|465|63
4|palmietfontein|489|79
4|patantswane|488|120
4|patent|492|80
4|paxengwe|461|75
4|pelangwe|484|96
4|penge|503|98
4|peninghotsa|522|42
4|perskebult|469|74
4|phafula|451|65
4|phahla|490|105
4|phalaborwa|533|80
4|phalakubeni|530|64
4|phaswane|519|33
4|phatsane|441|80
4|phaweni|520|36
4|phetole|456|74
4|phetwane|472|113
4|phiring|517|103
4|phoffu|454|74
4|phokwane|483|118
4|pholotsi|453|84
4|phosiri|481|97
4|photohlogwane|486|120
4|phugwane|521|40
4|phugwane|526|40
4|phungwe|545|111
4|pienaarsrivier|431|132
4|pile|509|32
4|pinkie|456|63
4|pitsaneng|477|108
4|platklip|481|119
4|platreef|453|82
4|polokwane|473|78
4|polokwane central|473|78
4|pony|388|117
4|portugal|464|90
4|poung|503|97
4|praktiseer|504|106
4|pruizen|458|92
4|pudiyakgopa|449|75
4|puleng|475|122
4|punda maria|529|28
4|quantock|498|71
4|radijoko|451|120
4|radingwane|487|105
4|radium|432|127
4|ramabaras kraal|414|71
4|ramakgaphola|464|72
4|ramalapa|458|71
4|ramatshowe|484|61
4|rambuda|507|33
4|ramogwerane|476|124
4|ramorake|481|95
4|rankins pass|417|104
4|raphahlelo|498|56
4|rapitsi|460|65
4|raskhutuma|501|52
4|ratombo|498|44
4|raymond estates|482|100
4|regdaar|474|55
4|regenoeg|469|86
4|rembander|505|43
4|renosterfontein|460|120
4|rhenosterfontein|417|105
4|rhenosterfontein|436|77
4|rhenosterkraal|384|102
4|rhulani|504|85
4|rietfontein|512|107
4|rietvlei|488|44
4|rita|479|67
4|ritakop|503|81
4|rivierplaats|478|90
4|rivierplaats|494|51
4|rolle|537|111
4|ronaldsey|539|120
4|rondedoorn|459|99
4|rooiberg|411|114
4|rooibosbult|399|88
4|rooifontein|466|108
4|rotterdam|502|58
4|royston|450|35
4|runnymede|508|68
4|rust de winter|442|131
4|rustenburg north|393|150
4|salwana|525|69
4|sambandou|516|30
4|sampse|482|95
4|sandbult|393|69
4|sandfontein|461|71
4|saselamani|522|35
4|sawutini|530|61
4|schiedam|451|105
4|schoemansdal|482|42
4|scotch camp|511|52
4|sebaeng|481|72
4|sebaeng|481|73
4|sebaeng|482|72
4|sebayeng|480|72
4|sebotane|450|49
4|seema|454|66
4|sefahlane|460|75
4|sefalaolo|479|95
4|sefosetladi|509|102
4|segoahleng|460|81
4|segole|443|66
4|segole|444|65
4|segops location|492|67
4|segorong|501|98
4|segwasi|488|78
4|sehlaku|497|107
4|sekakene|481|60
4|sekgakgapeng|450|65
4|sekgophokgophong|468|100
4|sekhukhuneland|490|100
4|sekhung|448|47
4|sekhuswane|478|111
4|sekopung|500|101
4|sekororoslokasie|506|92
4|sekuruwe|454|80
4|sekuruwe|464|60
4|sekurwaneng|477|94
4|sekwala|485|74
4|senator|501|16
4|sending|472|45
4|sengatane|467|75
4|senita|438|66
4|senthimulas location|484|46
4|sentrum|396|93
4|senwamokgope|498|58
4|seokodibeng|493|96
4|sepanapudi|461|75
4|sephaku|480|124
4|sephaphaneng|504|86
4|sepharene|448|79
4|sepitsi|477|102
4|septimus|499|27
4|serageng|472|111
4|serageng|476|112
4|serala|426|131
4|serare|501|83
4|seriteng|476|120
4|serokolo|487|93
4|serolorolo|510|68
4|sesalong|453|47
4|sesehu|483|99
4|sesesehu|484|99
4|sesete|536|106
4|seshego|470|76
4|seshego a|470|76
4|seshego c|470|76
4|seshego h|469|76
4|seswikaneng|478|100
4|setateng|424|64
4|sethonokgwa|452|24
4|setlaole|455|57
4|setotolwane|465|76
4|settlers|440|121
4|settlers pride|426|101
4|setuphulane|445|61
4|seville|500|41
4|sewale|458|46
4|shakoleng|461|58
4|shayandima|507|42
4|shewasaulu|505|44
4|shigalo|518|38
4|shikundu|521|34
4|shilowa|548|60
4|shiluvane|502|84
4|shingomeni|543|37
4|shingwidzi|518|42
4|shingwidzi|520|36
4|shingwidzi|544|46
4|shiphukuphuku|513|47
4|shirley|495|48
4|shiviti|522|57
4|sibasa|509|39
4|sigonde|518|15
4|sigonde|520|18
4|silwanas location|525|71
4|singapore|468|105
4|sinthumule|484|45
4|skeenshoek|458|38
4|skoonoord|492|113
4|skullpoint|499|23
4|sodoma|447|62
4|soetdorings|471|56
4|soetvelde|483|112
4|solitude|503|22
4|solomondale|480|71
4|somerset|541|120
4|spitskop|484|124
4|stable|511|47
4|steenbokpan|394|70
4|steenbokpan|395|70
4|steenbokpan|398|72
4|steillopbrug|443|58
4|sterkfontein|478|125
4|sterkloop|489|74
4|sterkrivier|447|89
4|stone edge|489|42
4|streatham|502|95
4|strydkraal|482|101
4|strydomsdrift|420|51
4|studholme|491|40
4|suid holland|453|78
4|sukani|518|54
4|sumsare|502|49
4|sunningdale|465|97
4|suswe|445|77
4|swale|493|101
4|swanepoelsrust|420|105
4|swartklip|390|121
4|swartwater|428|35
4|syferfontein b|484|124
4|tafelkop|474|125
4|takalani|513|36
4|talane|485|124
4|taung|459|70
4|taung|507|102
4|terveen|456|36
4|thabakgone|485|79
4|thabaleboto|482|125
4|thabamoopo|475|94
4|thabanapitsi|474|107
4|thabaneng|474|101
4|thabantsho|494|98
4|thabazimbi|399|106
4|thabina|501|82
4|thabina|502|81
4|thabo mbeki|421|55
4|thakgalang|480|78
4|thalahane|455|46
4|thamagane|475|98
4|the carousel entertainment centre|431|136
4|thengwe|512|29
4|theunispan|394|70
4|thohoyandou|510|39
4|tholo mosilone|487|119
4|tholongwe|481|81
4|thomo|521|51
4|thorndale|480|64
4|thulamahashi|535|112
4|thulani|543|108
4|thune|486|77
4|thupi|456|84
4|thusang|458|108
4|thusano|457|38
4|thutlane|444|73
4|tibane|457|67
4|ticvo tavo|453|68
4|tiekiedraai|483|101
4|tinmyne|448|84
4|titibe|485|71
4|tlhavekisa|542|108
4|tlhogoyanku|451|65
4|tlhonasedimong|448|37
4|toekoms|488|45
4|tokio|453|20
4|tolwe|441|41
4|tom|513|49
4|tom burke|420|44
4|tonash|447|32
4|tooseng|476|101
4|toroponje ntsho|477|87
4|tours|502|86
4|trascate|462|115
4|treves|449|61
4|trichardtsdal|507|89
4|troosmy|489|70
4|tsao|498|103
4|tsende|543|63
4|tshabvuma|511|39
4|tshabya|507|33
4|tshakhuma|503|43
4|tshamahansi|456|86
4|tshamulongwe|507|30
4|tshandama|511|31
4|tshandama|514|29
4|tshate|493|103
4|tshaulu|519|33
4|tshebeng|466|75
4|tshenzhelani|522|16
4|tshianzwani|517|37
4|tshiavha|503|34
4|tshifudi|517|34
4|tshiheni|502|36
4|tshikhwani|485|47
4|tshikonelo|518|36
4|tshikundu|518|37
4|tshikuyu|526|17
4|tshikwarani|479|44
4|tshilapfene|508|35
4|tshimbupfe|510|48
4|tshino|507|46
4|tshiozwi|485|45
4|tshipise|498|25
4|tshirolwe|492|37
4|tshishiru|502|29
4|tshiswenda|495|38
4|tshitale|492|56
4|tshitavha|499|39
4|tshitereke|510|36
4|tshithotholwe|515|34
4|tshituni|493|37
4|tshituni|494|36
4|tshitwi|498|32
4|tshivangani|508|49
4|tshivumbe|506|40
4|tshware|485|77
4|tsidintsing|494|96
4|tsimanyane|475|116
4|tskani|496|52
4|tsola metse|452|49
4|tswaing|481|102
4|tswaing|483|96
4|tswatago|473|110
4|tswatsane|459|49
4|tswenyane|514|102
4|tswera|514|31
4|tswinga|510|42
4|tuinplaas|447|119
4|tuissenek|429|85
4|tukakgomo|496|113
4|tweetstroom|424|100
4|twinvallei|462|94
4|two rivers estate|380|90
4|twyfelaar|498|104
4|tzaneen|498|75
4|uitkyk|491|43
4|uitsig|488|47
4|uitsig|491|72
4|uitspan|451|68
4|uitval|480|85
4|uitzicht|444|62
4|uniepark|473|80
4|upper shingwidzi|534|49
4|usutu|441|23
4|utlha|544|111
4|utsane|462|79
4|vaalboschlaagte|477|96
4|vaalkrans|494|69
4|vaalwater|424|94
4|vaalwater|424|89
4|valencia estate|502|77
4|van alphens viei|444|100
4|van der merwes kraal|472|110
4|veekraal|489|78
4|veeplaats|478|103
4|vendaland|513|40
4|verbrandehoek|489|77
4|verlief|496|62
4|vetfontein|471|32
4|vhutandabos|504|38
4|villa nora|424|65
4|villa nora|425|63
4|vivo|466|43
4|vlakfontein|480|126
4|volop|468|100
4|vongane|504|49
4|voorreg|458|120
4|voortrekkerspos|385|90
4|vrischgewaagd|480|124
4|vuwani|507|47
4|vygeboomdrift|507|49
4|wag n bietjie draai|399|110
4|wagendrift|480|60
4|waterpoort|479|37
4|waterval|453|95
4|waterval|467|86
4|waterval|467|88
4|waterval|469|86
4|weighton|490|80
4|welbeloond|506|76
4|welkom|462|100
4|weltevrede|488|46
4|weltevreden|451|67
4|weltevreden|475|112
4|welverdiend|540|106
4|westenburg|472|78
4|windhoek|493|99
4|winterhoek|437|48
4|wisane|537|113
4|witkoppies|445|112
4|wolkberg|486|84
4|wolwefontein|426|96
4|worcester|511|94
4|worcester|512|94
4|woudend|411|53
4|wyllies poort|490|37
4|xanthia|533|116
4|xaswita|522|39
4|yskor|399|107
4|zakeni|514|52
4|zebediela|465|94
4|zebedielas location|470|99
4|zoetkopjes|455|109
4|zwaartkop native location|498|111
4|zwartkop|395|114
5|aangewysd|466|176
5|aankomst|483|205
5|akani|536|110
5|alkmaar|522|142
5|allemansdrif|453|128
5|alpha|470|197
5|amersfoort|487|206
5|amersfoort|451|205
5|anysspruit|550|207
5|armburg|522|166
5|arnot|485|162
5|arthurs seat|529|109
5|aspley|459|196
5|augsburg|525|218
5|azalea|464|203
5|badfontein|505|138
5|balfour|442|192
5|balfour north|442|191
5|balmoral|455|159
5|bambi|505|144
5|bamokgoko|439|128
5|barberton|530|156
5|barclay vale|519|141
5|barretts|519|146
5|barvale|519|141
5|bekkersrust|478|186
5|belfast|493|152
5|benella|463|164
5|berbice|534|214
5|bethal|473|183
5|bethal east|474|182
5|bethalrand|473|182
5|bettys goed|525|175
5|bhundu|459|136
5|blesbok|472|164
5|blesboklaagte|462|169
5|blinkpan|472|168
5|bloedfontein|453|125
5|blyde|522|117
5|bob|563|140
5|boekenhouthoek|457|136
5|boerboomskraal|505|116
5|bojwana|534|129
5|bolla tau|533|108
5|bongani|533|127
5|boomplaas|488|175
5|borolo|455|129
5|bosbokrand|531|116
5|boschfontein|501|127
5|boschjeskop|523|137
5|boschkloof|465|148
5|boschrand|527|140
5|bosfontein|550|154
5|boshalte|511|139
5|boskrans|470|174
5|bosmanspan|482|168
5|bosoord|504|133
5|bothasberg|484|142
5|botshabelo|471|152
5|bourke|434|131
5|bovenvallei|538|210
5|brakfontein|478|137
5|brakfontein|478|204
5|brakfontein|479|184
5|brakfontein|481|192
5|brakfontein|486|204
5|braybank|477|164
5|brendan village|458|185
5|brereton|508|203
5|brereton park|509|203
5|breyten|492|177
5|broham|524|142
5|bromfield|473|200
5|broodsnyersplaas|474|167
5|bulpan|460|154
5|bulpan|460|155
5|bultfontein|441|128
5|burgersfort|504|110
5|burlington|536|108
5|bushman rock|531|133
5|buyisonto|533|115
5|cairnleith|444|192
5|calcutta|537|123
5|camden|495|189
5|carlchew|492|174
5|carolina|496|167
5|cassim park|491|186
5|casteel|529|112
5|cedarmont|456|198
5|charl cilliers|463|191
5|chavelgaza|538|120
5|chief magodongo|456|145
5|chochocho|532|111
5|chrissiesmeer|500|176
5|chweni|532|133
5|clare a|539|108
5|clare b|539|109
5|clare c|540|109
5|clarence|516|175
5|clewer|461|161
5|coalfields|493|173
5|coalville|462|166
5|cobalt|474|138
5|coetzeestroom|518|149
5|commondale|525|217
5|compound|562|145
5|coromandel|505|133
5|crestlands|445|189
5|crocodile valley estates|529|143
5|croquet lawn a|539|117
5|croquet lawn b|537|116
5|crossroads|502|148
5|daantjie|535|141
5|daantjielokasie|535|141
5|daggakraal|491|211
5|damwal|469|140
5|darling|468|206
5|davel|480|183
5|de hoop|490|122
5|de kraalen|524|210
5|del judor|464|160
5|delmas|445|170
5|delmas ext 2|445|170
5|dennesig|473|153
5|dennilton|462|135
5|die brug|560|97
5|die winkler|530|135
5|diepdale|521|183
5|diepfontein|475|178
5|dihekeng|448|126
5|dikgwale|453|132
5|dingleydale a|532|111
5|dingleydale b|533|110
5|dirkiesdorp|507|213
5|disa estates|552|149
5|ditlhagane|451|121
5|ditlhokwe|452|122
5|dixie|529|152
5|dollaaskraal|517|139
5|donnelly|455|194
5|doornkop|472|148
5|doornkop|509|131
5|dorpsplaas|487|194
5|douglas|470|165
5|draaikraal|493|132
5|draasloot|515|106
5|driefontein|508|204
5|driefontein|509|204
5|driekoppies|548|152
5|dudu|531|125
5|dullstroom|496|140
5|dumfries a|540|114
5|dumfries b|539|114
5|dumfries c|539|113
5|dundonald|522|174
5|dunoran|462|200
5|duvhapark|465|160
5|dwaleni|532|138
5|dwarsfontein|449|166
5|dzuweni|562|137
5|edinburgh a|535|110
5|edinburgh b|536|110
5|eendrag|452|180
5|eensaamheid|455|160
5|eglington a|541|109
5|eglington b|540|110
5|ekukhanyeni|454|136
5|ekulindeni|529|166
5|elandsdoorn|463|135
5|elandshoek|518|144
5|elegogoto|532|131
5|elegogoto|532|133
5|ellisdale|450|196
5|eloff|442|171
5|elundi|532|132
5|emakhazeni b|541|121
5|emakoko|536|133
5|emalahleni|465|159
5|emanzana|512|162
5|emanzini|533|130
5|embalenhle|459|186
5|embangweni|520|170
5|embhojeni|545|153
5|emgwenya|504|149
5|emkhondo|521|206
5|empuluzu|520|177
5|empumalanga|532|136
5|emtfuntini|551|151
5|emvelo|516|190
5|emzinoni|472|185
5|endicott|441|177
5|engcobaneni|534|131
5|enhlozana|524|198
5|enkangala|478|162
5|enon|490|205
5|entre nous|524|149
5|enumbi|534|129
5|enyalungu|533|139
5|enyamazaneni|535|141
5|ermelo|492|186
5|esibayeni|559|151
5|estancia|487|178
5|etjelembube|526|172
5|evander|460|184
5|evergreen|517|196
5|excelsior|511|158
5|exeter|541|113
5|faith hill estates|470|178
5|fayini|539|120
5|fernie|521|180
5|ferrobank|462|159
5|figtree|558|157
5|frenchbobs|538|153
5|ga boelang|527|107
5|ga botha|456|120
5|ga josepha|529|110
5|ga malekana|492|119
5|ga mapogo|456|127
5|ga matimpule|449|126
5|ga maubane|446|122
5|ga ramantshane|446|124
5|ga sekubu|520|120
5|ga tshwene|534|133
5|gammakola|457|131
5|gatehouse|531|133
5|gemsbokhoek|506|158
5|gemsbokspruit|452|140
5|gertsepan|446|124
5|glenmarsh|461|200
5|glenmore|523|175
5|godide|537|112
5|goededacht|447|170
5|goedehoop|471|170
5|goedehoop|487|170
5|goederede s|458|136
5|goedewill|504|140
5|goedhoop|485|189
5|good luck|559|147
5|gottenburg|543|108
5|gqweta|530|120
5|graigieburn|528|110
5|graskop|522|120
5|green valley|529|107
5|groblersdal|470|130
5|groot drakenstein|481|166
5|grootgewaagd|487|191
5|grootpan|460|165
5|grootpan|490|161
5|grootspruit|508|207
5|grootvlei|438|196
5|guthrie|526|148
5|gutshwa|533|136
5|gutshwa|535|134
5|haakdoringdraai|477|131
5|hanover|484|197
5|hanslaagte|499|120
5|hartbeesfontein|481|202
5|hartebeestspruit|498|193
5|hartelus|486|134
5|hazyview|533|125
5|hectorspruit|553|141
5|helvetia noord|503|147
5|hendrina|482|171
5|hendrinakrag|478|165
5|herbstfontein|446|199
5|highlands|534|157
5|hillsowen|534|148
5|hlalakahle|544|108
5|hlalanikahle|461|158
5|hlanganani|534|122
5|hlauhlau|534|138
5|hlavekisa|542|108
5|hlengesha|548|154
5|hoeveldrif|464|186
5|holnek|541|151
5|homestead|548|153
5|honeybird|537|150
5|hoogekraal|473|196
5|hoxani|536|123
5|humulani|541|111
5|hydro|499|150
5|insephe|511|199
5|inyati|542|114
5|islington|538|108
5|iswepe|511|199
5|ivaura estates|550|146
5|jackaroo park|465|158
5|jantjieshoek|499|216
5|jim brown|531|122
5|jongilanga|541|120
5|jonkerville|482|170
5|ka ngubane|521|162
5|kaapmuiden|540|145
5|kaapsehoop|520|147
5|kabete|453|127
5|kafferfontein|485|204
5|kafferspruit|486|190
5|kalkoenkrans|497|200
5|kamalamule|539|118
5|kamaqhekeza|559|151
5|kamhlushwa|553|150
5|kanonkop|473|154
5|kasibhejane|557|150
5|katoen|528|138
5|katsibane|443|124
5|kazibokwane|557|151
5|keerom|555|148
5|kellysville|508|127
5|kemps cottage|550|130
5|kendal|455|167
5|kenfield|456|196
5|kgapamadi|529|107
5|kgobokwane|460|129
5|khathazweni|483|127
5|khokhamoya|540|121
5|khomanani|539|117
5|kiepersol|530|126
5|kinross|459|181
5|klaserie private nature reserve|534|90
5|kleinfontein|471|187
5|kleinfontein|508|112
5|kleinfontein|511|112
5|klipfontein|453|165
5|klipfontein|465|160
5|klippan|465|164
5|klipplaatdrift|488|203
5|kliprivier|496|133
5|klipskool|507|136
5|klipspruit|443|165
5|koffiebank|487|168
5|kokwaneng|492|118
5|komati|473|168
5|komatipoort|562|141
5|kommetjie|531|214
5|kortlaagte|455|174
5|kranspan|491|171
5|kriel|466|175
5|kriel power station|462|176
5|krokodilbrug|560|138
5|kromfontein|463|168
5|kuilspruit|441|186
5|kuilsrivier|462|129
5|kumana|536|113
5|kumcogwaba|534|140
5|kwa phake|438|129
5|kwadela|480|183
5|kwaggafontein|454|137
5|kwaguqa|461|159
5|kwalugedlane|557|153
5|kwamandulu|559|157
5|kwamantlole|436|130
5|kwangema|510|206
5|kwarrielaagte|466|136
5|kwarsspruit|464|151
5|kwasipunu|559|158
5|kwathandeka|517|191
5|kwazanele|491|177
5|lammerkop|472|148
5|landau|463|162
5|landboukantoor|548|151
5|lebohang|453|180
5|leeuwfontein c|453|130
5|leeuwkraal|476|205
5|leeuwkuil|454|123
5|lefifi|444|127
5|lefiso|453|120
5|lefiswane|451|122
5|lehlaka park|463|171
5|lehwiting|519|111
5|leonie|436|129
5|leratong|446|140
5|leroro|521|107
5|leslie|453|179
5|ligfontein|526|129
5|lilydale|538|151
5|linga longa|539|151
5|lionelton|453|173
5|loding|448|128
5|lomatimond|556|149
5|london|523|114
5|longsight|510|111
5|lothair|508|180
5|louieville|539|151
5|louws creek|539|150
5|luckau|443|123
5|lukwatini|522|167
5|lundzi|519|183
5|luphisi|538|140
5|lydenburg|508|127
5|lynnville|463|159
5|mabaneis location|449|121
5|mabharule|542|119
5|mabhoko|457|130
5|maboke|529|112
5|machadodorp|501|151
5|madadeni|557|157
5|madlabantu|538|135
5|madras a|533|123
5|madyembeni|529|114
5|mafemani|531|115
5|magakadimeng|462|132
5|magareng|443|127
5|magogeni|550|156
5|magudu|554|160
5|mahlakwena|500|111
5|mahlobyanini|542|119
5|mahohos kraal|561|147
5|mahukule b|535|124
5|mahusha|533|129
5|mahushu|532|129
5|maizefield|476|191
5|majuba|484|210
5|makotopong|480|198
5|malamule|539|118
5|malekutu|535|132
5|malelane|546|144
5|malieveld valley forestry settlement|523|128
5|mamelodi|529|107
5|mananga|562|162
5|mangwazi|536|124
5|mangweni|557|154
5|mankolehlotlo|520|116
5|many waters|470|160
5|manyakatana|538|116
5|manyeleti game reserve|545|107
5|mapaleng a|529|107
5|mapaleng b|533|107
5|maphundlwane|527|173
5|mapoch|456|127
5|mapoer|480|136
5|mapulaneng view|531|117
5|marapjane|449|123
5|marapjane|449|124
5|marapyane|449|124
5|marble hall|467|122
5|maria trost|506|127
5|mariepskop state forest|523|106
5|marite|532|122
5|marloth park|556|138
5|marothobolong|456|132
5|maryvale farm|513|162
5|masakeng|530|116
5|masakhane|468|162
5|masana|530|117
5|mashishing|507|127
5|masibekela|557|159
5|masobye|435|130
5|mataffin|526|143
5|mathula|483|127
5|matibidi|519|106
5|matibidi|519|107
5|matla|461|176
5|matlala|460|125
5|matlala|462|130
5|matsamo|550|153
5|matsavana|537|116
5|matserepe|508|106
5|matshaye|539|115
5|matshiding|457|132
5|matshipe|459|135
5|matsulu|541|145
5|mauchsberg|520|125
5|maviljan a|531|117
5|maviljan b|531|116
5|mbangwane|560|116
5|mbombela|527|143
5|mbuzini|561|161
5|mbuzini|562|162
5|mdutjana|456|129
5|meerlus|472|164
5|meerlus|475|170
5|merlindale|468|172
5|metlerekeng|458|123
5|metsanangwana|456|121
5|meyerville|465|204
5|mgobode|553|159
5|mhati|548|143
5|mhlaba|532|119
5|mhlambanyatsi|547|150
5|mhloshana|550|156
5|mhluzi|472|154
5|mhluzi ext 4|471|155
5|mhluzi ext 8|471|154
5|middelburg|473|155
5|middelburg|449|174
5|middelplaas|548|153
5|minnaar|460|165
5|mission|531|107
5|mkhuhlu|537|123
5|mkhwanazi|447|194
5|mmahlabane|451|132
5|mmakola|456|122
5|mmametlhake|440|128
5|mogaba|515|106
5|moletsi|447|127
5|moloro|527|107
5|moloto south|444|142
5|mooifontein|489|201
5|mooiplaas|524|167
5|mooiplaas|525|218
5|moolman|523|212
5|morea|533|111
5|moremela|519|107
5|moremela|521|109
5|morgenster|486|174
5|morgenzon|478|195
5|morolaneng|527|113
5|morwe|454|131
5|mosesrivier|469|131
5|mosesriviersmond|469|123
5|motati|457|133
5|motetema|473|127
5|moteti|452|127
5|motlailane|506|106
5|motlamogale|528|111
5|motlamogatsane|529|108
5|mount sheba|518|120
5|mpakeni|538|143
5|mpanganeni|561|162
5|mpheleng|462|131
5|mphenyatsatsi|530|117
5|msogwaba|534|141
5|mthenti|459|131
5|mtimba|534|128
5|mzinti|555|152
5|nayfair estates|479|180
5|nazareth|492|164
5|nederland park|492|187
5|neeuwplaas|484|173
5|nelspruti|527|143
5|nelsville|529|143
5|new ermelo|493|186
5|new forest b|534|112
5|new largo|455|163
5|new line|528|108
5|ngema tribal trust|512|208
5|ngodini|533|137
5|ngodwana|517|147
5|ngwenyeni|560|153
5|ngwenyeni|561|150
5|nhlazatje|521|166
5|nilgekozen|522|203
5|nkambeni|533|127
5|nkosini|481|127
5|nokaneng|443|126
5|nooitgedacht|484|195
5|nooitgedacht|509|124
5|noordkaap|531|150
5|norman|441|127
5|norman estate|455|195
5|nsikazi|532|133
5|nsikazi|537|134
5|nthrowane|447|195
5|ntunda|555|153
5|ntwane|465|136
5|numbi|533|125
5|nyokosela|518|109
5|nyongane|535|125
5|oakley|536|120
5|ogies|459|166
5|ohrigstad|513|113
5|ohrigstad settlement|512|112
5|onverwag|528|117
5|onverwags|461|201
5|oranje|489|172
5|orinoco a|530|113
5|orinoco b|530|112
5|orinoco c|532|113
5|oshoek|499|132
5|padgesvlei|469|196
5|palmietfontein|490|210
5|pankop|435|130
5|panorama|511|148
5|paxton|463|157
5|pelgrims rust|449|197
5|pelindaba|529|107
5|perdekop|479|212
5|persida|439|172
5|phake|439|129
5|phasha|532|137
5|phepene|508|123
5|phiva|556|149
5|phoenix|464|167
5|phola|458|164
5|piet retief|521|206
5|pilgrims rest|519|119
5|pinewood|449|168
5|potgietershoop|558|207
5|pretoriuskop|538|130
5|pullens hope|478|165
5|pumalanga|527|143
5|rabelaisruskamp|546|101
5|rankaile|437|129
5|rapotokwane|444|129
5|rathoke|458|121
5|redhill|522|175
5|reedstream park|463|171
5|relani|530|114
5|retvallei|485|185
5|reyno ridge|465|161
5|rhenosterhoek|516|131
5|richmond|529|123
5|rietfontein|463|144
5|rietfontein|522|127
5|rietkol|441|171
5|rietkuil|485|162
5|rietvlei|513|140
5|rivoni|529|112
5|rolyna estates|454|175
5|roodekrans|514|108
5|rooibloem|464|174
5|rooiboklaagte a|531|108
5|rooiboklaagte b|530|109
5|rooifontein|444|126
5|roossenekal|490|131
5|rooybank|459|189
5|rosshill|521|131
5|rulani|542|118
5|running waters|530|127
5|russeldene|444|192
5|sabi sand game reserve|546|115
5|sabie|520|127
5|sabie park|545|122
5|sabierivier|532|125
5|saint george|495|123
5|saint helen|482|175
5|saint johns mission|528|154
5|saint pauls|512|139
5|sakhile|464|204
5|salique state forest|526|107
5|sandrivier|534|125
5|sarana hall|532|127
5|schoemansdal|546|152
5|schoemanskloof|507|142
5|schoonoord|484|164
5|seabe|445|124
5|secunda|462|187
5|secunda exit 6|464|185
5|seekoeigat|556|138
5|segokgo|447|127
5|sehlakwane|484|129
5|sekrepeng|532|122
5|selapi|525|156
5|senotlelo|454|125
5|setlhake|528|109
5|seville a|543|110
5|seville b|544|110
5|seville c|543|109
5|sewefontein|482|194
5|shata|530|114
5|shatale|530|115
5|sheba|533|152
5|sheepmoor|503|194
5|shiyalongubo|538|151
5|shongwe|546|151
5|shongwe mission|560|142
5|sibange|557|159
5|sidlamafa|553|151
5|sihlangu|556|158
5|sikhwahlane|556|155
5|silinda|532|121
5|singobile|538|152
5|siphelanyane|538|138
5|siyabuswa|458|128
5|siyathuthuka|492|151
5|sizanane|471|169
5|skilpadfontein|449|124
5|skoonplaas|551|154
5|skukuza|549|123
5|sleutelfontein|453|126
5|snymansbult|521|151
5|somaroboro|450|137
5|somerplaats|513|131
5|sonheuwel|527|144
5|sparta|546|115
5|spinnekop|515|196
5|spitskop|489|184
5|spitspunt|453|121
5|springbok|468|167
5|springfontein|492|168
5|standerton|465|203
5|standerton ext 6|464|204
5|stanfieldhill|464|202
5|steelpoort|500|112
5|sterkloop|487|145
5|sterkspruit|511|139
5|steynsdorp|527|169
5|stoffberg|450|140
5|stomp|460|131
5|strazon estates|454|171
5|sulphur springs|532|213
5|sun valley in|446|168
5|swalala|532|128
5|swalluwnest|524|174
5|swartfontein|526|132
5|talfelkop|484|184
5|tambisha|457|132
5|tasakani|530|107
5|tasbet park|465|161
5|teka mahala|536|122
5|tekwane|533|143
5|thaba kgwali|438|197
5|thabakgolo|529|115
5|thabana|458|127
5|thambokhulu|560|162
5|the gem|515|178
5|the rocks|451|164
5|the sands|531|133
5|theareng|461|133
5|theuns|463|192
5|thorndale|544|109
5|thornybush game reserve|537|101
5|thubelihle|467|173
5|thulamahashe|536|112
5|thuli|453|180
5|tienfontein|484|171
5|timbavati|540|98
5|tiyimeleni a|536|119
5|tiyimeleni b|538|119
5|tjakastad|522|164
5|tokologo|471|155
5|tonga|560|151
5|tongwe|556|151
5|tonteldoos|491|136
5|torburnlea|505|153
5|tranquilitas camping|505|151
5|trichardt|465|185
5|tsakani|530|108
5|tshaka|521|164
5|tshikannosi|454|123
5|tshunelani a|534|111
5|tshunelani b|534|111
5|tswafeng|527|114
5|tutuka|469|196
5|tweedronk|474|202
5|uitkyk|464|178
5|uitskot|486|166
5|uitvlug|456|121
5|uitvlugt|489|123
5|uitvlugt|490|123
5|umbabat nature reserve|541|88
5|umbila|441|175
5|utlha a|544|111
5|utlha b|544|111
5|vaalbank|451|129
5|vaalhoek|520|113
5|vaalkrans|468|168
5|valsfontein|459|128
5|van dyks|468|168
5|vandyksdrif|468|168
5|varty|546|114
5|vergesig|524|142
5|violet bank|529|114
5|violetbank a|530|113
5|violetbank b|530|113
5|violetbank d|529|112
5|vlakbult|554|149
5|vlakfontein|487|165
5|vlakfontein|493|180
5|vlakkloof|513|203
5|vlaklaagte bb|451|137
5|vlaklaagte een|451|137
5|vlaklaagte twee|451|139
5|vogelstruisfontein|472|204
5|volksrust|488|220
5|vukuzakhe|488|220
5|wagenbietjieshoek|502|143
5|wakkerstroom|497|220
5|wales|528|111
5|walkraal|460|129
5|warburton|509|174
5|waterval|508|112
5|waterval boven|504|149
5|waterval onder|506|150
5|weimershoek|501|134
5|weltevreden|474|218
5|weltevreden|513|137
5|wesselton|491|185
5|wesselton ext 6|491|185
5|westoe|514|186
5|white river|529|137
5|wildebeesfontein|476|172
5|wilgefontein|446|202
5|wilhelmina|500|201
5|willemsdal|448|195
5|willis myline|547|149
5|willowgrange|463|201
5|winterkamp|472|141
5|witbank|448|184
5|witfontein|456|133
5|witnek|452|137
5|wittenberg|521|210
5|wolfenkop|456|145
5|wrosemore|460|196
5|wyedrif|454|128
5|xikhusese|533|107
5|zamenkomst|457|123
5|ziest|536|155
5|zoo als hy lykt|487|198
5|zwelisha|534|139
6|aapdraai|354|143
6|aasvogelboom|416|133
6|abbey|231|188
6|adderley|250|213
6|agisanang|342|187
6|ainslie|270|190
6|akron|268|197
6|alabama|369|200
6|albanie|271|220
6|albert|259|218
6|alettasrus|295|191
6|algiers|279|190
6|amalia|314|216
6|ardath|247|209
6|ardath|248|210
6|ariston|372|203
6|ashfield|249|180
6|assen|406|130
6|athole|271|197
6|atlanta|405|132
6|atlanta|411|138
6|austrey|283|183
6|avon|239|186
6|avondster|319|223
6|ayr|245|198
6|babelegi|430|138
6|bahurutshe|262|175
6|bahurutshe|329|183
6|bailey brith|275|219
6|baillie park|389|194
6|bakerville|352|164
6|bakubung lodge|386|137
6|bakwena ba magopa|422|146
6|bala|389|142
6|bankdrif|301|234
6|bantu township|392|149
6|bapong|379|136
6|bapong|409|153
6|baraseba|404|146
6|baratiwa|247|203
6|bareki|244|182
6|barnaby|265|214
6|barnet|245|187
6|barolong boo ratshidi|335|159
6|bathlaping ba ga mothibi|298|238
6|bathobatho|329|173
6|battlemound|266|201
6|bedwang|424|125
6|beestekraal|402|142
6|beestekraal|405|138
6|bendell|264|205
6|berwick|242|183
6|berwick|242|184
6|bethanie|406|146
6|bethel|337|167
6|bewley|338|149
6|bierkraal|381|126
6|biesiesvlei|345|180
6|bloemhof|334|232
6|blydeville|354|172
6|bodenstein|365|178
6|bodibe|343|167
6|boekenhoutfontein|423|145
6|boetrand|372|201
6|boetsap|293|245
6|boikhutso|353|172
6|boipelo|283|229
6|boitekong|394|149
6|boitekong ext 2|396|148
6|boitumelong|333|232
6|bojalapotsane|266|216
6|bojating|398|131
6|bokkraal|365|157
6|bolelatlou|251|190
6|bollantlokwe|420|126
6|bonabona|260|174
6|bonmail|269|167
6|boons|393|163
6|borakalalo|346|135
6|boriteng|386|129
6|borothamadi|344|140
6|bosdam|301|223
6|bosfontein|409|152
6|boshoek|388|143
6|bosplaas|430|136
6|bospoort|356|190
6|bosra|244|203
6|bothetheletsa|269|221
6|bothetheletsa|270|222
6|bothithong|271|208
6|botlhaolelo|341|137
6|botshabelo|322|156
6|botshabelo|420|136
6|bowen|260|164
6|brakfontein|373|150
6|brakkloof|378|143
6|bray|266|142
6|breetsvlei|394|166
6|brits|412|149
6|broedersput|316|198
6|broederstroom|416|156
6|brooksby|337|175
6|buampsa|391|147
6|buffelsfontein|378|202
6|buffelshoek|390|153
6|buffelspoort|402|154
6|buffelspoort|402|156
6|buffelspruit|416|140
6|buffelsvallei|372|185
6|bull run|268|196
6|burgersdorp|354|171
6|bushy park|273|220
6|bute|247|170
6|buxton|299|231
6|bylfontein|253|211
6|cahar|257|198
6|campden|251|165
6|carlisonia|355|163
6|carousel view|431|136
6|cassel|276|204
6|charlesdale|255|214
6|chickenwood|256|201
6|cholang|245|174
6|christiana|318|243
6|clapham|259|198
6|clyde|243|184
6|coetzersdam|286|197
6|coligny|360|178
6|colston|271|216
6|colville|256|206
6|conway|248|167
6|corsham|243|196
6|cottonend|257|214
6|crafthole|282|182
6|crayfield|262|201
6|crayfield|263|201
6|crayfield|263|202
6|cronjes boomen|368|126
6|darnall|250|181
6|davidskuil|379|133
6|dawlish|252|200
6|de wildt|418|149
6|deal|246|170
6|deelpan|332|177
6|deelpan|334|178
6|delareyville|329|193
6|deorham|259|201
6|deorham|259|203
6|deorham|260|199
6|deorham|260|200
6|derby|386|161
6|derdepoort|363|109
6|dertig|428|135
6|derwent|243|191
6|derwent|244|189
6|devonlea|306|194
6|dewar|263|211
6|diamantkuil|343|214
6|diaz|245|192
6|die putte|422|126
6|dihatshwe|264|168
6|dijwe|261|167
6|dikebu|419|132
6|dikgatlon|244|210
6|dikgophaneng|417|133
6|dikgwaneng|274|212
6|dikhuting|308|231
6|dikolobeng|261|212
6|dilopye|427|139
6|dinake|253|175
6|dinokana|344|142
6|dinokaneng|370|121
6|dipetleloana|425|126
6|dipodi|278|193
6|dipompong|418|139
6|diretsaneng|300|229
6|dirkiesrus|302|178
6|dirojaneng|273|209
6|dirubi|326|183
6|disaneng|321|155
6|disaneng|321|158
6|disaneng|323|157
6|dithakong|271|209
6|ditlharepaneng|264|223
6|ditlolamarumo|275|210
6|ditshilabeleng|269|219
6|ditshipeng|270|203
6|ditshipeng|271|204
6|ditshoswaneng|260|221
6|djdibaneng|271|211
6|dominionville|362|201
6|doornhoek|347|126
6|doornlaagte|331|180
6|doornlaagte|332|181
6|doornlaagte|347|126
6|doornspruit|374|137
6|doringkloof|370|146
6|doringpoort|392|132
6|dovesdale|381|181
6|drieangle|324|185
6|driefontein|258|173
6|driefontein|341|166
6|driefontein|347|129
6|driehoek|339|170
6|driehoek|347|127
6|driestat|399|129
6|drillhole|271|197
6|dryharts|303|220
6|duikersbos|340|165
6|dupperspos|364|186
6|dutton|242|188
6|egham|252|167
6|egham|252|169
6|elandsputte|352|163
6|elston|262|214
6|enselsrus|332|175
6|erfplaas|249|212
6|erma|358|196
6|eskdale|266|196
6|esperanza|258|216
6|eureka|273|194
6|everton|261|218
6|ewbank|253|213
6|ewbanks store|260|173
6|fafung|413|131
6|fochville|402|184
6|freedom|317|162
6|freedom park|393|146
6|ga dibove|251|209
6|ga disane|259|218
6|ga habedi|417|130
6|ga honyane|270|210
6|ga huhuwe|272|210
6|ga jantjie|265|224
6|ga kgale|391|148
6|ga kgwe|273|211
6|ga koi koi|335|161
6|ga kwate|418|148
6|ga lotlhare|254|211
6|ga lotolo|247|216
6|ga luka|391|144
6|ga madikwe|263|173
6|ga madubu|272|205
6|ga madubu|274|204
6|ga makgatle|272|206
6|ga maloka|352|181
6|ga mamebe|272|203
6|ga masepa|267|227
6|ga masilela|387|129
6|ga mathako|366|142
6|ga matshogo|346|143
6|ga moeka|422|137
6|ga mogopa|378|169
6|ga moheele|245|208
6|ga mokake|307|230
6|ga mokgatlha|363|135
6|ga mokomela|264|218
6|ga mokone|426|140
6|ga mopedi|249|215
6|ga morona|268|202
6|ga moseki|257|213
6|ga mothibi|258|222
6|ga mothibi|266|223
6|ga motlatla|369|167
6|ga motle|423|138
6|ga motlhware|254|219
6|ga motlogelwa|251|207
6|ga motsage|260|172
6|ga motsamai|246|214
6|ga motsoko|278|191
6|ga ntatelang|257|220
6|ga pitiela|253|196
6|ga popo|270|207
6|ga ralebelwane|321|179
6|ga ramatale|263|212
6|ga ramodingwana|364|174
6|ga ramoga|389|130
6|ga ramokoka|400|129
6|ga ramotsekwane|273|212
6|ga rankuwa|420|149
6|ga raphiri|386|129
6|ga rasai|409|130
6|ga sebolao|250|218
6|ga sehubane|251|217
6|ga sehunelo|257|209
6|ga sehunelo|262|207
6|ga sese|242|210
6|ga skawu|264|217
6|ga suping|350|115
6|ga tatisi|273|207
6|ga thameng|271|206
6|ga thameng|271|212
6|ga tipe|242|209
6|ga titi|343|136
6|gadikame|274|211
6|galisili|257|212
6|gamollo|253|219
6|ganap|248|193
6|ganap|250|192
6|ganap|250|193
6|ganghae|263|221
6|gankwane|255|169
6|gannahoek|282|195
6|gannalaagte|332|184
6|ganyesa|283|189
6|garantlapane|419|136
6|garatau|329|164
6|gariele|252|216
6|gatlalakgomo|268|216
6|gatong|272|208
6|geelblom|316|236
6|geelboom|247|213
6|geelhout park|391|151
6|geluksoord|318|242
6|gelukspan|335|172
6|gelukspan|335|173
6|gelukspan|335|174
6|gelukspan|336|172
6|gemsbokvlakte|295|161
6|gerdau|352|184
6|geysdorp|323|186
6|glaudina|335|207
6|glen red|274|204
6|glimlag|343|216
6|goedbegin|250|199
6|goedgevond|367|129
6|goedgevonden|378|171
6|goedgevonden|381|171
6|goodwood|286|183
6|goorathebe|350|115
6|gopane|341|136
6|goratau|330|161
6|gosport|251|170
6|grantion|256|208
6|grantleigh|338|158
6|greenwich|245|171
6|grimbeek park|388|194
6|groot marico|363|148
6|haaskraal|386|196
6|hakboslaagte|354|178
6|halifax|249|173
6|hammanskraal|431|140
6|harpington|387|197
6|harrow|249|177
6|hartbeesfontein|364|196
6|hartbeespoort|416|153
6|hartbeestfontein a|403|141
6|hartebeesfontein|377|201
6|hartebeespoort|415|156
6|hartsrivier|332|197
6|hauptsrus|359|187
6|heathview|326|162
6|heathview|327|162
6|heavyrest mission|303|224
6|hebron|421|146
6|heiso|270|218
6|hellsgate|340|160
6|hermansburg|396|147
6|hertzog|251|211
6|heystekrand|393|135
6|hobbs hope|253|196
6|hoekfontein|417|149
6|holbeck|247|187
6|howden|250|167
6|huhudi|303|204
6|husfeldt|341|213
6|ifafi|417|154
6|ikageng|386|195
6|ikopeleng|334|151
6|ilkley|247|166
6|ilsley|245|193
6|iowa|281|205
6|ipelegeng|323|214
6|itekeng|345|179
6|itireleng|275|196
6|itireleng|303|229
6|itsoseng|344|168
6|itsoseng unit 1|344|167
6|itsoseng unit 2|344|168
6|itsoseng unit 3|344|168
6|jacksonstuin|411|153
6|jacobsdal|351|149
6|jakkalsput|263|214
6|jan kempdorp|306|243
6|jericho|413|137
6|jonkersrus|312|175
6|jouberton|370|201
6|justitia|338|214
6|kabayatlhose|252|176
6|kagamayasha|324|159
6|kagiso|258|176
6|kagiso|259|175
6|kakoje|259|208
6|kakoshong|379|132
6|kalkheuvel|416|159
6|kalkpan|345|125
6|kamden|273|220
6|kana|395|147
6|kanana|371|204
6|kang|262|168
6|kankuru|272|219
6|kapsteel|339|170
6|karmeel|314|189
6|kayakulu|372|127
6|keang|269|206
6|keatuka|347|128
6|keeleys ranch|305|167
6|keisersrus|293|168
6|kekana|431|138
6|kelokilwe|267|202
6|kelokilwe|268|201
6|kelso|247|192
6|kelso|249|190
6|kgabalatsane|419|145
6|kgamatha|389|125
6|kganong|264|215
6|kganwane|274|202
6|kgareyatlhose|261|171
6|kgobadi|302|218
6|kgokgojane|276|195
6|kgokgole|274|194
6|kgomo kgomo|412|136
6|kgomohute|260|211
6|kgomotso|333|173
6|kgoroya ga tshekedi|243|211
6|kgwedimopitlo|319|182
6|khabetlwane|260|216
6|khaukhwe|299|219
6|khavakhulu|372|127
6|khibes village|249|214
6|khibitswane|304|227
6|khudu|256|165
6|khudunkgwane|291|181
6|khuma|380|199
6|khunkwe|258|171
6|khunwana|325|180
6|kibikwe|266|164
6|kibitlwe|267|165
6|kierserville|355|171
6|kikafela|272|222
6|kirstonia|266|142
6|klaarkom|269|218
6|klaarstroom|332|164
6|klein corsham|244|197
6|klein harrow|249|179
6|klein tsamarose|274|218
6|klein tswaing|283|201
6|klerksdorp|372|199
6|kliniek|250|205
6|klipdrif|393|191
6|klipdrif|394|189
6|klipdrif nedersetting|395|190
6|klipfontein|276|219
6|klipgat|419|142
6|klippan|421|141
6|klipplaatdrif|375|181
6|kluitfontein|402|195
6|koedoesfontein|364|150
6|koedoespoort|419|134
6|kogorwane|240|180
6|koikoi|331|162
6|kokomeng|314|231
6|kokonye|273|214
6|kokosi|401|185
6|kolobeng|380|129
6|kolofane|425|134
6|konke|258|162
6|konke|260|162
6|konke|260|164
6|kopela|331|182
6|kophou|408|159
6|kosmos|415|154
6|koster|381|159
6|kraaipan|323|176
6|krokodilkraal|416|147
6|kromkuil|423|139
6|kroondal|396|153
6|kruisfontein|423|146
6|kruissar|270|214
6|kubu|342|136
6|kubuga|267|206
6|kubuge|267|204
6|kubuge|269|204
6|kuilenburg|359|130
6|kwa chaneng|389|140
6|kwa luka|390|142
6|kwadithakong|335|163
6|kwadithakong|336|163
6|kwadithakong|338|164
6|kwaggafontein|354|150
6|kwamakubung|332|160
6|kwamakubung|332|161
6|kwamakubung|334|162
6|kwamatikiring|335|160
6|kwammatlhwaela|421|133
6|kwaratsiepane|424|137
6|kwarriekraal|407|125
6|kwasetlopo|336|162
6|kwidi|301|157
6|laaspomp|276|192
6|labera|289|158
6|laxey|246|194
6|lead mine|365|156
6|lebaleng|423|145
6|leboneng|430|138
6|lebonkeng|274|205
6|lebotlwane|418|125
6|ledig|386|138
6|leeds|248|183
6|leeudoringstad|357|215
6|leeudrif|404|183
6|leeukop|407|150
6|leeukraal|430|135
6|leeuwkuil|371|133
6|lefaragatlhe|392|149
6|legogolwe|392|127
6|legonyane|412|135
6|lehurutshe|347|143
6|lejakane|265|172
6|lekgophung|349|115
6|lekkerrus|402|156
6|lekubu|352|139
6|lekutung|388|129
6|lenatong|417|129
6|lengwelenowe|263|225
6|lenotong|391|147
6|lerulaneng|417|145
6|lesetlheng|389|130
6|lesobeng|388|126
6|lesung|398|145
6|lethakeng|374|130
6|lethola|304|228
6|letlhabile|415|143
6|letsapa|323|176
6|lichtenburg|354|171
6|linopen|253|197
6|liversedge|357|141
6|lobatieng|343|130
6|lobotane|342|131
6|lobutsane|272|211
6|logagane|308|157
6|logaganeng|262|220
6|logaging|302|162
6|logobate|256|212
6|lokaleng|275|208
6|lokaleng|334|156
6|lokammona|300|230
6|lokapane|264|204
6|lokgalong|331|153
6|lokihakane|258|217
6|lokotsi|335|170
6|lokung|329|156
6|lomanyaneng|335|160
6|lone star texas|417|153
6|longaneng|311|231
6|longhirst|261|199
6|loopeng|255|197
6|lophalaphala|255|219
6|losasaneno|296|247
6|losmytjerrie|373|120
6|lotlapa|272|198
6|lotlhakane|270|212
6|lotlhakane|335|165
6|lotlhakeng|250|204
6|lotlhakeng|253|217
6|lotlhogori|333|165
6|loubsersrus|364|116
6|louisdal|330|175
6|louwna|282|201
6|lower majeakgoro|300|237
6|lower mayeakgoro|300|237
6|lurie|246|189
6|lutlake|254|211
6|mabaalstad|371|157
6|mabele a podi|392|135
6|mabeskraal|377|131
6|mabitse|399|146
6|maboloka|415|141
6|maboloko|415|141
6|mabone|258|167
6|mabone|258|168
6|mabule|291|155
6|madabana|342|137
6|madiakgama|286|174
6|madibe|326|159
6|madibe|332|165
6|madibe makgabane|327|162
6|madibeng|235|188
6|madibogo|319|182
6|madibogo pan|318|185
6|madikwe|368|138
6|madikwe game reserve|358|113
6|madingwane|238|187
6|madinonyane|268|197
6|madinyane|415|139
6|madipelesa|291|242
6|madithoke|265|173
6|madutle|337|144
6|maeng|262|166
6|maer jan|252|173
6|mafikaneng|273|207
6|mafikeng|336|159
6|magaabue|282|190
6|magagaaphiri|305|233
6|magalane|384|124
6|magobe|257|221
6|magobeng|269|207
6|magobeng|275|214
6|magogoe|336|158
6|magogong|306|232
6|magolaneng|243|213
6|magonata|250|194
6|magong|384|123
6|magwagwe|251|186
6|magwagwe|252|188
6|magwagwe|263|224
6|magwagwe|274|211
6|mahukubung|267|225
6|mahukubung|268|225
6|mahukubung|268|226
6|mahukubung|323|176
6|maile|395|141
6|maile|393|140
6|maipeeng|245|211
6|maipeng|329|172
6|majakaneng|409|154
6|majaneng|323|184
6|majaneng|430|138
6|majeng|323|182
6|makadibeng|261|216
6|makalaneng|272|213
6|makan|416|147
6|makanyaneng|419|143
6|makapanstad|425|133
6|makarakong|252|183
6|makgabetlwane|418|135
6|makgakgane|317|156
6|makgaladi|268|222
6|makgobis stadt|316|154
6|makgope|380|128
6|makgori|305|158
6|makgori|311|227
6|makokskraal|372|179
6|makolokwe|407|149
6|makouspan|335|169
6|makwassie|348|218
6|makweleng|375|130
6|malapo oog|349|160
6|mallaphiri|395|142
6|malmanie oog|350|157
6|mammutla|295|249
6|mamontsane|272|211
6|mamoratwe|255|221
6|manaaneng|254|188
6|manamakgoteng|392|128
6|manamela|373|130
6|manamolela|327|185
6|manamolela|327|186
6|mankaipaya|369|122
6|mankgekgetha|416|131
6|manoka|403|147
6|manoko|305|229
6|manokwane|305|228
6|manonyane|326|184
6|mansfield|304|175
6|manthestad|309|228
6|mantsa|333|167
6|mantsho|378|126
6|manwane|340|137
6|manyeding|265|224
6|manyeding|265|226
6|maokantsi|270|209
6|mapaputle|378|123
6|mapella|418|148
6|maphephane|341|133
6|maphiniki|250|207
6|maphoitsile|305|230
6|mapitiki|257|169
6|mapitiki|257|172
6|mapoch|420|142
6|mapoteng|259|221
6|maputsane|270|210
6|maputsane|271|210
6|marakana|397|145
6|marapalalo|380|125
6|march|243|199
6|march|243|200
6|mareetsane|328|170
6|maretlwana|367|128
6|maria moed|249|198
6|mariba|270|216
6|marico wes|363|147
6|marikana|401|152
6|maropeng|254|220
6|marotaneng|252|191
6|marotaneng|301|233
6|marotobolo|258|219
6|marthasdal|252|214
6|martor|247|207
6|marubiseng|305|225
6|masamane|299|157
6|masankong|245|212
6|masekolane|371|131
6|masewu|348|139
6|mashutlhe|327|155
6|mashutlhe|327|158
6|mashutlhe|328|156
6|masibi|323|156
6|masilabeleng|245|201
6|masilabetsane|266|201
6|masosobane|390|148
6|maswehatshe|274|201
6|matemeng|271|206
6|mathanthanyaneng|263|220
6|mathibestad|427|135
6|mathopestat|392|165
6|matila|340|168
6|matlapeng|375|136
6|matlhabanenong|268|220
6|matlhabatlhaba|265|173
6|matlhagame|383|129
6|matlhase|339|144
6|matlhatlhale|276|212
6|matloding|256|168
6|matloding|300|161
6|matluetla|337|142
6|matolong|304|229
6|matooster|384|137
6|matrooster|384|137
6|matsaneng|259|171
6|matshaneng|268|208
6|matsiapane|338|140
6|matuye|253|219
6|maumong|401|147
6|mayeakgoro|301|238
6|mazista|374|153
6|medunsa|421|149
6|meganeng|301|217
6|meiringspark|371|200
6|melodie|416|153
6|melorane|362|115
6|melrose|257|197
6|melrose|257|198
6|merindol|388|166
6|mesa|384|184
6|meseg|357|139
6|metsemantsi|248|206
6|metsemantsi 1|245|205
6|metsemantsi 2|246|205
6|metsemantsi 3|247|203
6|metsemantsi 4|247|203
6|metsemantsi 5|248|201
6|metsemantsi 6|248|204
6|metsetoro|253|172
6|metsikgetlane|371|137
6|metswetsaneng|265|218
6|mfidikoe|397|150
6|migdol|329|201
6|mimosa|324|214
6|mimosa park|401|201
6|mimosa park inn|395|187
6|minto number two|253|215
6|mmabatho|335|158
6|mmabatho unit 15|333|158
6|mmaipitlwane|237|184
6|mmakau|417|148
6|mmakaunyana|421|138
6|mmakaunyane|416|139
6|mmanawane|325|155
6|mmantserre|388|121
6|mmaphuti|260|173
6|mmasebudule|359|125
6|mmatau|372|133
6|mmatoro|247|208
6|mmolayatshephe|267|173
6|mmolayatshephe|268|173
6|mmopyane|387|120
6|mmorogong|398|128
6|mmukubyane|419|123
6|mmunyaneng|253|208
6|modderspruit|408|153
6|modiane|420|130
6|modikwe|404|144
6|modikwe|404|145
6|modimola|329|159
6|modimola morwamarapo|330|161
6|modimong|378|136
6|modimong|384|117
6|modimong|385|116
6|modimung|311|224
6|modiselele|265|170
6|moed|249|196
6|moedvernier|265|209
6|moedwil|383|149
6|mofufutso|327|181
6|mofufutso|327|183
6|mogalaneng|270|171
6|mogoditshane|380|123
6|mogogelo|425|138
6|mogohlwaneng|427|126
6|mogono|391|143
6|mogononong|269|207
6|mogosane|332|154
6|mogwase|392|135
6|mogwase|394|131
6|mohuti|319|156
6|moiletswane|418|139
6|mokalamosesane|256|220
6|mokaleng|343|136
6|mokalwamakgoa|255|216
6|mokasa i|302|231
6|mokasa ii|301|230
6|mokgalong|252|175
6|mokgalwane|329|184
6|mokgalwaneng|384|115
6|mokgareng|302|228
6|mokgoatsi|366|134
6|mokgola|353|137
6|mokobisi|315|180
6|mokope|324|184
6|molale|301|222
6|molatedi|366|117
6|molatswaneng|273|207
6|moletsamongwe|331|156
6|molewane|339|156
6|mololema|313|232
6|molomowapitsana|253|209
6|moloporivier|287|153
6|molorwe|381|127
6|monetsi|265|165
6|monnakato|394|138
6|mononono|391|125
6|montshiwa|332|157
6|monyenyane|251|181
6|mooibank|387|195
6|mooifontein|334|175
6|mooinooi|404|154
6|mooipan|331|179
6|mookaothupa|299|231
6|mooke|411|126
6|moolagwane|267|219
6|morna|270|191
6|morokwa|325|174
6|morokwaneng|266|168
6|morokweng|268|169
6|morokweng|310|229
6|morotowontshe|248|217
6|morpeth|258|203
6|morula sun|422|144
6|morwatshetlha|330|163
6|mosakong|273|209
6|moshoso|308|228
6|mositlane|282|182
6|mosito|380|131
6|moswana|285|186
6|mothanthanyaneng|309|233
6|mothong|271|224
6|motlhabe|382|126
6|motlhabeng|334|158
6|motlhokaditse|321|175
6|motshikiri|401|135
6|motswedi|344|135
6|motsweding|301|234
6|moubana|371|135
6|moumong|417|148
6|mphonyoke|383|124
6|mudubung|393|164
6|museva|253|218
6|naauwpoort|333|172
6|nchaning|249|207
6|neira|255|217
6|neserhof|372|201
6|nevin|252|196
6|niemeer|381|187
6|nietverdiend|354|124
6|niks|268|223
6|nkajaneng|260|209
6|nkogolwe|376|125
6|nkwedumang|344|133
6|nonceba|374|121
6|nooitgedacht|373|148
6|nooitgedacht|400|146
6|norlim|299|231
6|noupoort|388|188
6|ntsana le metsing|383|125
6|ntsopile|415|146
6|ntswanahatshe|302|217
6|ntswaneng|249|208
6|ntswelengwe|263|224
6|ntsweng|250|215
6|ntsweng|250|216
6|nuwe eersterus|425|140
6|oceola|260|205
6|olverton|427|126
6|ooseinde|355|170
6|ophir|273|195
6|opraap|368|186
6|oranje|265|211
6|oraredi|253|209
6|orkney|373|205
6|ottosdal|349|198
6|ottoshoop|347|154
6|ou thomas se loop|368|136
6|padstow|248|198
6|palasane|249|169
6|pansdrif|410|146
6|pautlane|262|161
6|pelindaba|417|155
6|pelindaba|417|156
6|pembroke|272|193
6|pender|253|203
6|pender|254|203
6|pender|254|204
6|pender|255|203
6|penryn|243|200
6|perth|244|183
6|phaposane|288|187
6|phatsima|385|139
6|phepane|252|169
6|phiring|318|155
6|phitshane|316|153
6|phokeng|390|147
6|pholofolo|313|233
6|pholoholo|312|232
6|phomolong|249|201
6|phomolong|250|202
6|phomolong|250|205
6|phomolong|251|206
6|photsaneng|398|151
6|phuting|392|130
6|piet plessis|291|171
6|piet se bos|249|214
6|pilanesberg center|388|133
6|pitsedisulejang|366|124
6|pitsong|308|230
6|pomfret|260|157
6|potchefstroom|388|194
6|povall|271|199
6|povall|272|199
6|promosa|386|193
6|protea park|392|152
6|puaneng|344|141
6|pudumong|303|222
6|putfontein|366|175
6|quest mine|377|194
6|rabokala|416|144
6|rabusula|420|135
6|radia congwa|259|217
6|raghas|326|157
6|ralitsalibe|253|209
6|ramabesa|316|181
6|ramala|403|149
6|ramatale|259|207
6|ramokabati|276|206
6|ramokikwana|273|212
6|ramolapong|418|148
6|ramosibitswana|383|121
6|rankelenyane|399|147
6|rathipa|395|145
6|ratsegae|370|131
6|raubenheim|313|211
6|redbarn|269|163
6|reebokfontein wes|372|196
6|reivilo|283|229
6|renostervlei|427|128
6|rentse village|331|173
6|rentsevillage|331|173
6|riet vley|275|212
6|rietfontein|294|240
6|rietfontein|401|155
6|rietvlei|358|153
6|roelofs kamp|291|170
6|roodekuil|414|133
6|rooibank|243|202
6|rooigrond|341|161
6|rooikoppies|413|148
6|rooipoort|392|196
6|rooiput|267|209
6|rooiwal|303|229
6|roosendal|334|169
6|roosplaas|334|175
6|rowell|268|224
6|rugby|248|194
6|ruigtesloo|415|125
6|ruitjesvlakte|347|124
6|rusfontein|249|207
6|rustenburg|393|151
6|ruthven|246|200
6|rykaartspos|371|186
6|ryno|270|194
6|saamwerk|250|194
6|saamwerk|345|192
6|saamwerk|349|192
6|sacville|387|192
6|safari tuine|393|152
6|sakhrol|369|200
6|sakutswane|341|126
6|salaneng|245|179
6|salaneng|275|209
6|saleng|325|182
6|sandfontein|413|152
6|sandpoortjie|351|140
6|sannieshof|342|186
6|saracen|277|216
6|sark|241|189
6|sasane|313|159
6|saulspoort|390|130
6|schoemansville|416|153
6|schoongezicht|335|179
6|schoongezicht|338|166
6|schoongezicht|376|142
6|schweizer reneke|324|213
6|seane|342|131
6|seatlane|254|176
6|sedibeng|247|213
6|sedu kung|311|232
6|segwaelane|406|150
6|segwaneng|276|208
6|sehuba|337|162
6|sekampaneng|429|140
6|sekgwasankwe|258|192
6|sekhing|299|240
6|selepe|422|126
6|selobane|251|178
6|sengoma|344|121
6|seoding|256|221
6|seoding|297|242
6|seolong|378|129
6|sephai|413|133
6|seringa stad|419|145
6|serutube|395|145
6|sesibitswe|369|141
6|setabeng|259|160
6|setete|348|142
6|setlagode|317|176
6|setlhakeng|274|210
6|setshwatshwaneng|260|198
6|setuat|298|196
6|severn|236|189
6|seweding|333|159
6|shakung|417|137
6|shaleng|293|243
6|shaleng|319|174
6|shippards gift|276|203
6|shipton|262|204
6|shukran|354|171
6|shushulin|245|208
6|sias|336|177
6|siberia|329|175
6|sikwane|346|123
6|silkaatskop|364|125
6|silveroaks|380|153
6|skitter|266|211
6|slagboom|421|124
6|slough|254|200
6|slurry|343|157
6|smauswane|262|217
6|snymansvlei|354|150
6|sonop|409|150
6|soshanguve|419|144
6|soshanguve south|421|147
6|soutbos|276|170
6|southey|277|196
6|soutpomp|239|188
6|springbokpan|340|169
6|springvale|378|200
6|steilnek|306|165
6|stella|308|187
6|stella|301|224
6|stewartby|355|170
6|stilfontein|376|199
6|stillerus|272|216
6|stinkwater|426|139
6|stoffelshoek|248|160
6|suikerbostuin|389|157
6|sun city|388|137
6|sun village|388|138
6|supingstad|350|115
6|sutelong|419|129
6|suurman|428|139
6|swartbooistad|426|134
6|swartboom|425|125
6|swartdamstat|422|137
6|swartkopfonteinhek|347|118
6|swartruggens|373|150
6|sweethome|259|223
6|sweethome|260|223
6|sydney|245|173
6|syferkuil|363|186
6|taaibosbult|386|200
6|takaneng|299|230
6|tamasikwa|299|231
6|taung|305|227
6|tay|240|184
6|tekort|244|192
6|tenby|255|200
6|thaba sione|328|179
6|thabantswana|407|151
6|thabeng|401|129
6|thamoyantshe|257|219
6|thekwane|398|150
6|thelesho|330|164
6|thelesho|331|164
6|thepe|321|177
6|thlabane|392|150
6|thladistad|422|131
6|thomasdale|267|210
6|thomeng|298|234
6|thota va tau|296|249
6|thotayamoku|266|216
6|thultwane|318|178
6|thulwe|428|132
6|thusong|334|173
6|tigane|364|195
6|tiokweng|371|144
6|tlapeng|248|208
6|tlapeng|280|191
6|tlapeng|329|153
6|tlaseng|397|143
6|tlhabane|392|150
6|tlhabologang|359|178
6|tlhakajeng|325|177
6|tlhakgameng|289|184
6|tlhatlhaganyane|382|132
6|tokolwane|268|215
6|tornado|408|153
6|torrington|355|138
6|tosca|275|159
6|tra blanca|267|213
6|trassievlakte|260|199
6|trom|255|190
6|trotsville|347|214
6|tsaelengwe|267|221
6|tsamarose|273|217
6|tseng|257|164
6|tsetse|337|153
6|tsetse|377|172
6|tshaneng|389|140
6|tshetshu|271|170
6|tshetshwana|270|171
6|tshidilamolomo|301|157
6|tshoupane|254|165
6|tshunyane|331|166
6|tshwara|418|149
6|tshwee|410|135
6|tsilwana|245|181
6|tsineng|244|209
6|tsineng kop|243|208
6|tsitsing|396|142
6|tsoe|245|178
6|tsoe|247|175
6|tswaaneng|389|129
6|tswedintlhe|307|227
6|tswelelang|348|215
6|tuhutsang|265|166
6|tumaskop|379|134
6|turfvlakte|392|149
6|tweed|234|188
6|tweelingspan|313|228
6|twycross|351|175
6|tygerfontein|392|201
6|uitkoms|252|197
6|uitkyk|333|173
6|uitlanderskraal|375|128
6|umzimhle|375|203
6|utsili|254|210
6|vaal reefs|375|203
6|vaalboschhoek|293|237
6|vaalpan|256|191
6|vaalplaats|336|177
6|vanwykshuis|280|150
6|ventersdorp|378|177
6|verdwaal|345|168
6|vergelee|284|155
6|vermaas|348|186
6|vicedale|293|198
6|viera|258|195
6|viera|261|192
6|vlakfontein|378|132
6|vlakfontein|381|136
6|vlakfontein|400|164
6|vlakpan|268|210
6|vlakplaats|373|131
6|vorstershoop|242|158
6|vrede|368|142
6|vrisgewaagd|372|135
6|vryburg|303|204
6|vrygees|274|199
6|vrywillig|298|176
6|vyfhoek|389|194
6|washington|266|220
6|water fouche|258|183
6|water fouche|259|182
6|wegdraai|363|129
6|welbedacht|347|144
6|weltevreden|330|177
6|weltevreden|331|176
6|welverdiend|340|166
6|west derby|261|223
6|west end|400|201
6|westhuyzen|330|227
6|wevedeen|399|143
6|whitby|244|188
6|wilgeboom|389|196
6|wilgeboomspruit|359|147
6|wilkoppies|373|199
6|winterveld|421|140
6|witfontein|354|200
6|witkleigat|344|122
6|witpan|321|200
6|witpan|333|182
6|witpoort|353|212
6|witputs|255|215
6|witrantjie|381|135
6|wolmaransstad|348|214
6|wondermere|357|153
6|worthy|263|205
6|wydhoek|387|136
6|wykeham|351|138
6|zaphiri|255|212
6|zeerust|351|145
7|aggeneys|91|296
7|alexander bay|7|271
7|alheit|152|277
7|annasgeluk|272|224
7|annashoop|243|273
7|annisfontein|21|264
7|arbeidsvreug|180|320
7|ariemagom|180|255
7|ariesputs|142|272
7|asbosbam|196|366
7|aseries puts|144|252
7|askham|161|205
7|aucampsrus|238|255
7|auchas|19|260
7|augrabies|146|272
7|augrabies|148|274
7|badenhorstdam|206|337
7|balburney|178|300
7|barker|274|240
7|barkly west|295|268
7|bastersput 1|186|322
7|bastersput 2|188|323
7|batlharo|252|218
7|beaconsfield|305|277
7|beesdam|196|336
7|beginsil|156|203
7|bergsig|188|356
7|bergsputte|261|281
7|bessiedam|171|336
7|bethulie|179|351
7|biesies|51|323
7|blaauboskom|134|342
7|blaauwkrantz|213|370
7|bladgrond noord|128|281
7|blesbokhoek|70|350
7|blinkklip|204|367
7|bloekomhoogte|169|334
7|bloubospan|232|268
7|bloupoort 2|197|355
7|blouputs|183|322
7|blouvlei|195|356
7|boegoeberg|211|287
7|boegoeberg besproeiings nedersetting|199|277
7|boegoeberg dam|212|290
7|boitshoko|242|260
7|bojelakgomo|244|247
7|bokkraal|276|221
7|boksputs|163|268
7|bolelakgapu|276|232
7|bonfoi|221|300
7|boomrivier|175|324
7|boorwater|222|301
7|bosbult 1|192|320
7|bossjesdam|178|333
7|bowden|259|262
7|brakboschkolk|160|269
7|brakputs|131|365
7|brandkloof|59|306
7|brandvlei|150|348
7|bretby|258|240
7|brierspan|202|300
7|britstown|259|353
7|brospan|169|345
7|brussel|178|300
7|buchufontein|118|339
7|bucklands|265|290
7|bucklegraf|212|295
7|bulkrans|230|258
7|bulsny|138|327
7|bussons kloof|154|269
7|calvinia|125|389
7|campbell|266|279
7|carnarvon|210|368
7|carolusberg|59|314
7|cassandra|305|277
7|christiana|179|256
7|cillie|154|277
7|clearwater|276|273
7|colesberg|316|358
7|colville|304|276
7|concordia|59|310
7|constantia|193|328
7|content|307|256
7|copperton|216|325
7|cruachan|202|326
7|curries camp|170|274
7|daberas|17|259
7|daberas|23|282
7|dagboetie|196|342
7|dagbreek|179|307
7|dagbreek|236|230
7|damplaats|247|270
7|damskolk|137|343
7|danielskuil|260|254
7|de aar|277|355
7|de bakke 1|169|309
7|de beers farm|304|282
7|de bruynsrus|198|337
7|de halt|147|242
7|de hoek|207|326
7|de hoop|192|326
7|de kruis|66|344
7|de kruis 1|176|314
7|de kruis 2|176|316
7|de niel|181|328
7|de rust 1|176|296
7|de vloere|138|353
7|dedeben|222|217
7|deelfontein|269|369
7|deelpan|219|312
7|delportshoop|288|264
7|delvitle|209|368
7|deniel|199|328
7|dibeng|236|230
7|die hoek|175|322
7|diemansput suid|189|327
7|donkiekraal|189|246
7|doornbank|246|270
7|doringrivier|38|287
7|douglas|269|290
7|draghoender|210|303
7|driehoek|200|323
7|driekop 1|171|306
7|driekop 3|172|303
7|drieweeksleegte|210|367
7|drifsand|17|264
7|drift hotel|308|250
7|droogeboom|193|366
7|droogenhoutputs|184|325
7|duikersdal|225|291
7|dwarsvlei|273|225
7|edenville|192|298
7|eierdopput|204|319
7|eirdopput|204|313
7|eksteenfontein|34|280
7|eksteenkuil|172|276
7|el toro park|303|278
7|eldorado|204|325
7|eldorado|231|188
7|elim|208|331
7|erlanksrus|245|223
7|eureka|213|323
7|exelsior|180|358
7|faans grove|222|217
7|farview|208|333
7|fort peddie|275|262
7|fransenville|181|318
7|fraserburg|187|407
7|futchersplaas|302|256
7|ga malelo|243|205
7|ga tlhose|249|241
7|galeshewe|303|276
7|gamoep|76|325
7|gannaholte|169|331
7|gannapoortjie|199|350
7|gannaput|199|277
7|ganspan|304|245
7|gariep|197|272
7|garies|61|352
7|geduld|183|319
7|geelbeksdam 1|216|305
7|geelbeksdam 2|218|304
7|geelbospan|201|293
7|geluk|274|225
7|gemsbokbult|188|291
7|genadedal|223|284
7|genoembies|49|343
7|gerhardtsput|178|300
7|geselskap|187|316
7|glen allen|225|313
7|glosam|242|250
7|goodluck|213|340
7|goop|52|318
7|grasbult|198|364
7|grasbult|213|314
7|graspan|222|333
7|grasrug|273|231
7|grassmoor|212|326
7|green island|7|272
7|grey hill|276|252
7|griekwastad|250|281
7|groblershoop|204|283
7|groendal|220|304
7|groot mier|145|195
7|groot witberg|217|295
7|grootberg|51|340
7|grootderm|11|268
7|grootdrink|196|270
7|grootdrink|215|185
7|grootmis|28|314
7|haakdoorn|169|322
7|hadison park|303|278
7|halfpadrivier|134|350
7|hanover|293|373
7|hanover road|296|368
7|happy valley|211|311
7|hartebeest vlakte|189|277
7|hartswater|305|236
7|hedley plains|189|316
7|helpmekaar|175|345
7|helpmekaar|201|316
7|henkries mond|66|284
7|heuningneskloof|296|296
7|hex river|242|368
7|higgs hope|250|301
7|hoeveld|173|341
7|holboskolk|189|330
7|holgat|17|285
7|homevale|303|275
7|hondeklipbaai|35|342
7|hondepan|211|340
7|hoogland|215|230
7|hopetown|280|313
7|hotazel|239|214
7|houniams|80|283
7|hutchinson|247|390
7|ikhutseng|307|252
7|inkbos|208|367
7|irene|210|306
7|jackson|171|301
7|jagpad|189|246
7|jakkalsputs|23|274
7|jobseputs|160|353
7|johnniesdale|180|316
7|johnniesluck|191|312
7|kaaldraai|274|255
7|kaffir kolk|154|369
7|kaffirskloof|213|364
7|kaimoepslaagte|135|303
7|kakamas|155|278
7|kakamas oos|156|278
7|kalaharigrens|228|232
7|kalkdam|289|280
7|kamassies|71|330
7|kameelboom|214|302
7|kameelhoek|240|260
7|kameelpoort|190|288
7|kamieskroon|59|337
7|kanoneiland|172|273
7|kareeboomcyfer|223|286
7|karkams|57|344
7|karnmelkkolk|190|357
7|karoedap|28|291
7|karos|190|263
7|karreeputs|269|249
7|karringmelkskolk|189|352
7|kathu|242|234
7|keimoes|168|275
7|kenhardt|175|302
7|kenilworth|305|276
7|kheis|193|298
7|khosis|250|242
7|khubus|25|265
7|khudutlou|279|233
7|khuis|201|192
7|kielder 1|210|324
7|kielder 2|210|321
7|kikafela|272|224
7|kimberley|304|277
7|klavervlei|129|335
7|klein droehout|184|328
7|klein gelukpan 1|203|316
7|klein gelukpan 2|203|317
7|klein koegab|161|290
7|klein koning|261|233
7|klein mier nommer een|143|195
7|klein mottelsrivier|180|305
7|klein nourivier|66|337
7|klein rosynebos|161|291
7|klein springbokoog|190|339
7|klein witberg|216|294
7|kleinberg|199|330
7|kleinvlei|191|335
7|kleinzee|28|315
7|klerkshoop|192|361
7|klipaar|141|219
7|klipdam|300|260
7|kliphoogte|39|287
7|klippunt|174|270
7|koedoeskloof|204|362
7|koegasbrug|217|300
7|koegasbrug|218|300
7|koekoeb|163|279
7|koeris|69|294
7|koeskop|17|265
7|koiingnaas|35|337
7|komaggas|43|320
7|kommetjiesdam|220|344
7|kompromise|146|415
7|koning|263|233
7|koodoosbergdrift store|291|285
7|koopmansfontein|278|256
7|koppies dam|298|281
7|kortdoorn|9|270
7|kotzeshoop|46|275
7|kotzesrus|55|368
7|kouefontein|39|287
7|kraalkop|192|289
7|kraankuil|283|324
7|kristal|536|192
7|krugersdam|222|237
7|kurrees|176|253
7|kuruman|256|224
7|kutlwano|302|260
7|kuyasa|317|358
7|kwaggakolk|201|346
7|kwankwenkwazi|302|265
7|la kocks hoop|197|291
7|lambrechtsdrif|194|267
7|langbaken|181|325
7|langberg|48|353
7|leerkrans|188|263
7|leeu bos|137|193
7|leeukloof|172|366
7|lek lek|275|220
7|lekkersing|28|288
7|leliefontein|64|342
7|lepelfontein|55|372
7|lime acres|258|261
7|limestone kraal|279|263
7|limewell|223|281
7|location|174|301
7|loeriesfontein|113|368
7|lohatlha|243|249
7|longlands|289|265
7|lothakane|247|240
7|louisvale|176|270
7|louretha|220|320
7|louwsrust|169|323
7|lovedale|210|296
7|lower dikgatlhong|238|210
7|loxton|217|389
7|loxtonvale|165|276
7|lupanie|228|248
7|lupapazi|160|421
7|lushof|175|320
7|lutzburg|156|277
7|maansrus|178|318
7|majeng|299|252
7|malanswil|177|324
7|malherbe|208|218
7|maltrap|202|330
7|mancorp mine|241|259
7|mantshilibeni|163|418
7|marchand|151|277
7|maremane|244|247
7|marlo|217|343
7|maruping|143|143
7|marydale|209|304
7|marys rust|169|297
7|matjieskloof|56|315
7|matlakeng|245|246
7|matsap|231|276
7|melkboom|171|288
7|melkrivier|59|322
7|melkstort|222|285
7|meltonwold|232|388
7|merino|196|322
7|merino dale|274|270
7|merriman|263|379
7|meruche|250|268
7|merwelaagte|203|313
7|middel|219|299
7|middel koegas|219|299
7|middelerf|187|294
7|middelfontein|213|368
7|middelfourieskolk|212|336
7|modderfontein|32|280
7|moghul park|304|276
7|mokala|232|250
7|mon repos|300|285
7|mooipan|234|286
7|mooirivier|136|200
7|moolmansdam|193|291
7|moreson|187|327
7|moreson|198|348
7|morrels puts|195|305
7|mothibistad|258|221
7|mount rupert|294|253
7|mountain view|207|293
7|murasie|190|318
7|nababeep|53|312
7|namaroep|57|343
7|naries|62|353
7|narrap|58|311
7|neilersdrif|168|277
7|neus|159|279
7|new park|304|277
7|newlands|209|368
7|niekerks|289|266
7|niekerkshoop|235|301
7|nietemin|201|344
7|nieuwepos|147|340
7|nieuwoudtville|101|385
7|nigramoep|46|309
7|noenieput|138|226
7|nokanna|223|254
7|norokei|166|241
7|norvalspont|329|355
7|noupoort|311|377
7|nrougas noord|172|291
7|ntshatshongo|157|420
7|nuwebegin|194|361
7|nuwedam|202|350
7|nuwerus 2|173|332
7|nuwerus nc|179|266
7|nuwevlei|220|297
7|oakglen|292|372
7|ograbie west|131|353
7|okiep|57|312
7|olie rivier|276|284
7|olifantshoek|231|244
7|onderste doornknie|146|305
7|ongedad|214|213
7|onseepkans|108|277
7|onverwags|187|363
7|orania|291|321
7|oranjevallei|175|269
7|osbak|62|355
7|ou opdam|145|293
7|paballelo|177|264
7|pampierstad|301|238
7|papkuil|265|266
7|pappa raas|192|351
7|patryspan|198|307
7|paulshoek|70|344
7|pelindaba|298|290
7|pella|103|289
7|pescodia|304|277
7|petersburg|251|226
7|petersus|186|337
7|petrusville|300|332
7|philandersbron|136|198
7|philipstown|294|347
7|pierings|180|332
7|pieserton house|251|269
7|plaathoek|46|315
7|plaatjiesdam|226|276
7|platdam|190|365
7|platsambok|221|329
7|plooysburg|285|289
7|pniel estates|290|270
7|pniel estates|292|270
7|pofadder|111|293
7|poljaspoort|218|293
7|poortjie|216|318
7|popolis|331|370
7|port nolloth|20|298
7|postmasburg|243|260
7|potfontein|281|337
7|prieska|231|315
7|progress|177|265
7|putsies|149|282
7|putsies b|180|308
7|putsonderwater|201|297
7|raaswater|176|271
7|redirile|302|275
7|remount camp|302|275
7|reneen|115|415
7|rensville|257|224
7|request|222|351
7|reservoir|298|272
7|rhodesdene|303|277
7|richmond|275|387
7|ridgewater|206|322
7|riemvasmaak|144|265
7|rietbergmyn|57|307
7|rietfontein|134|195
7|rietfontein|250|250
7|rietgat|277|221
7|rietkloof|178|361
7|rietkloof|223|270
7|ritchie|298|289
7|riverton|302|268
7|riviera|303|277
7|rivierplaas|186|361
7|ronalds vlei|304|279
7|rooidam|65|351
7|rooidam|201|344
7|rooidam|217|293
7|rooifontein|70|331
7|rooikoenap|126|284
7|rooikoppies|258|281
7|rooilyf|199|280
7|rooipan|203|320
7|rooipan|289|278
7|rooipunt|166|312
7|rooiputs|167|249
7|rooivloer|150|255
7|rooiwal suid|46|275
7|rosedale|210|331
7|rosedale ext 2|176|265
7|ruimte|199|360
7|rusten|222|230
7|rusten|269|239
7|rykheersputs|136|244
7|saaipoort|208|363
7|saalspan|203|323
7|sabiesies|31|277
7|sakrivier|149|365
7|salsola|208|314
7|sanddrif|17|264
7|sandfontein|95|287
7|sandkoppie hut|144|322
7|saulstraat|136|205
7|schepkolk|138|198
7|schmidtsdrif|279|275
7|schroder|153|277
7|seekoebaard annex|210|294
7|seekoebaard number two|212|292
7|seekoeibaardsnek|216|287
7|ses brugge|175|269
7|sidi barrani|184|306
7|sishen|240|238
7|skeerhok|184|290
7|skeerwater|218|234
7|skerpioenkolk|141|330
7|skerpioenpunt|208|283
7|skietfontein|208|368
7|skulpfontein|32|333
7|smiths mine|295|257
7|smits kraal|234|273
7|soebatsfontein|46|333
7|somnaas|34|335
7|sonderpan oos|200|294
7|sonderwaterkraal|100|405
7|sonop veepos|191|317
7|sonstraal|221|210
7|soul city|302|277
7|soutputs|213|288
7|soutrivier|142|305
7|soutrivier|179|314
7|speelmanshoek|58|348
7|spesbona|197|320
7|springbok|57|315
7|steinkopf|51|298
7|stiebeuelvlei|167|346
7|stillerus|205|290
7|stilstaan en afspring|170|320
7|stilverwag|204|320
7|stink puts|140|340
7|stinkbrak|207|335
7|stofbakkies|104|315
7|strandfontein|49|368
7|straussburg|181|264
7|struishoek|35|281
7|strydenburg|265|326
7|stuurmanspoort|204|360
7|subridge|223|286
7|suikersteek|139|262
7|sukses|194|351
7|sultanaoord|185|264
7|sutherland|157|427
7|sutton|234|223
7|swartbaadjie|211|365
7|swartbaken|181|309
7|swartbaken|189|347
7|swartkop|176|268
7|swartkop|33|327
7|swartkop|171|334
7|swartkoppies|240|265
7|swartkopspan|210|301
7|swartmodder|153|248
7|swartoup|113|286
7|sydney on vaal|288|265
7|tarka se kop|193|313
7|teebus|301|385
7|the bend|297|271
7|tierputs|199|367
7|tipperary|271|241
7|titiespan|199|306
7|toekoms|182|345
7|toekoms|202|333
7|trooilapspan|187|272
7|tweeloop|41|318
7|uithou|204|233
7|uitkoms|60|321
7|uitkoms|207|327
7|uitkoms|222|297
7|uitkyk|138|327
7|uitsoek|193|223
7|uitvlug|214|307
7|uitzicht|161|298
7|ulco|284|259
7|ulyate|211|242
7|upington|178|265
7|upper gong gong|292|267
7|vaal koppies|181|268
7|vaalpunt|184|341
7|vaalput|197|330
7|vaalputs|182|300
7|vaderlandspan|172|322
7|valspan|306|243
7|van der spuy|215|246
7|van roois vlei|138|238
7|van wyksvlei|199|343
7|van wyksvlei settlements|199|341
7|van zylsrus|207|200
7|vanderkloof|303|329
7|varsput|182|299
7|veepos|194|320
7|veepos 1|218|290
7|veepos 2|222|289
7|veertien strome|308|249
7|veggat|43|312
7|vendors puts|149|331
7|vergaderplek|288|242
7|vergenoeg|243|259
7|vermeulensput|187|332
7|verneukpan|171|334
7|verschep|150|308
7|verschep|177|292
7|victoria west|245|386
7|vioolsdrif|48|278
7|visagiesfontein|13|279
7|vivierspan|203|328
7|vleiplaas|202|335
7|vliegpan|202|335
7|vollgraaffsig|199|276
7|volminksvlei|174|348
7|volop|220|284
7|voorspoed|177|317
7|vosburg|237|353
7|vredelus|204|339
7|vredelus|212|368
7|vriesklip|59|303
7|waldecks plant|291|266
7|wallekraal|43|345
7|warrenton|307|251
7|waterval|212|293
7|wegdraai|200|281
7|welgelegen|176|285
7|weltevrede|174|353
7|werda|197|324
7|west end|303|277
7|westerberg|217|301
7|westerburg|181|302
7|whyenbah|222|222
7|wielkolk laagte|166|367
7|wilgenhoutsdrif|195|268
7|williston|166|384
7|wilmae|286|263
7|wilput|249|351
7|windsorton|302|260
7|windsorton road|306|261
7|winton|227|226
7|witdam|204|334
7|witdorp|174|290
7|witdrop 1|179|288
7|witdrop 2|180|288
7|witfontein|220|313
7|witkalk|173|331
7|witkoppies 1|183|312
7|witkoppies 2|187|313
7|witput|204|363
7|witputs|266|262
7|witputs|291|249
7|wolfberg|44|304
7|ysterdoring|176|323
7|zandbergshoop|173|313
7|zandvlei|204|355
7|zirkie|234|285
7|zonderhule south|166|315
7|zwaar draai|150|273
7|zwartwater|16|266
8|aan de doorns|115|481
8|aangenaam|228|472
8|aasfontein|128|524
8|abbotsdale|85|472
8|agulhas|134|527
8|albertina|190|501
8|alfalfa|116|484
8|alfalfa|137|491
8|alphen|77|493
8|amalienstein|185|472
8|an de waterkant|74|495
8|angora|135|491
8|anysberg|160|473
8|aprilskraal|99|499
8|arabella country state|102|506
8|arniston|141|520
8|ashton|135|486
8|askraal|164|498
8|athlone|79|492
8|atlantis|78|475
8|aurora|79|440
8|avontuur|247|482
8|avonwood|82|490
8|baardskeerdersbos|117|517
8|baileys cottage|78|498
8|bains kloof|101|477
8|bakklysdrift|151|497
8|bakoven|75|491
8|banghoek|94|490
8|bantry bay|75|490
8|barandas|242|471
8|barrington|236|489
8|barrydale|159|489
8|baviaanshoek|121|458
8|bayview|209|499
8|beacon island estate|254|496
8|beaufort west|226|425
8|belhar|84|491
8|bella vista|108|465
8|belle ombre|77|493
8|bellville|84|489
8|bellville south|84|490
8|belthorn|79|492
8|belville|84|489
8|bereaville|116|495
8|berghoek|193|474
8|bergplaas|229|489
8|bergrivier|73|449
8|bergsig|213|495
8|bergvliet|77|495
8|bergwater|213|463
8|bersig|193|473
8|bettys bay|94|507
8|bibbys hoek|239|490
8|bierberg|130|459
8|biesiesfontein|57|370
8|big bay|78|484
8|bishop lavis|82|491
8|bishopscourt|77|493
8|bitterfontein|71|371
8|bitterwater|204|442
8|blanco|220|491
8|blands drift|195|499
8|blauwvlei|98|479
8|blesmerrie|133|443
8|bloekombos|88|487
8|blommendal|85|488
8|blomtuin|85|488
8|blouberg|79|486
8|blouberg strand|79|486
8|bloubergstrand|78|485
8|bloubergsvlei|79|483
8|bloupunt|220|475
8|blue downs|86|492
8|bo kaap|76|490
8|bo kouga|257|479
8|bo oakdale|84|488
8|boerboonfontein|154|482
8|boesmanspad|140|489
8|boggoms bay|202|504
8|bomakierie|80|491
8|bongolethu|214|476
8|bongoletu|213|476
8|bonnievale|136|490
8|bonnievale|206|490
8|bontheuwel|81|491
8|boplaas|214|471
8|borcherds|222|493
8|bosmanskloof|118|494
8|bothasig|81|487
8|bothastrand|214|495
8|botrivier|104|502
8|bottelary|65|458
8|botterkloof|183|506
8|bovenfontein|74|457
8|bracken hill|246|494
8|brackenfell|86|488
8|brakfontein a|78|361
8|brakkefontein|78|478
8|brandfontein|128|524
8|brandrivier|170|488
8|brandvlei|111|482
8|brandwacht|112|477
8|brandwag|207|496
8|bredasdorp|134|515
8|breerivier|105|473
8|brenton on sea|242|496
8|bridgeton|212|477
8|bridgetown|80|491
8|brightwater|75|505
8|briza|79|486
8|brooklands|75|500
8|brooklyn|78|489
8|brookwood|75|497
8|browns farms|81|493
8|bruintjiesrivier|141|492
8|buffeljagsrivier|152|495
8|buffelsbaai|240|497
8|buffelsdrif|233|481
8|buffelskloof|200|473
8|burgundy estate|81|486
8|bushman drannings|158|491
8|cafda village|79|495
8|caledon|112|502
8|calitzdorp|193|474
8|calizdorp|193|474
8|camfer|220|486
8|camphill village|81|476
8|camps bay|75|491
8|cape gate|86|487
8|cape town|76|490
8|cape winelands|97|472
8|cederberg|97|427
8|century city|79|488
8|ceres|108|467
8|chantecler|85|487
8|charleston hill|97|482
8|chatsworth|82|474
8|chemory|75|498
8|churchhaven|64|459
8|citrusdal|98|435
8|clanwilliam|93|418
8|claremont|78|492
8|clareport|93|508
8|clifton|75|490
8|cloeteskraal|146|503
8|cloetesville|92|489
8|clovelly|77|498
8|conradie|80|490
8|constantia|76|494
8|constantia heights|77|493
8|conville|222|492
8|covie|262|491
8|cravenby|82|490
8|crawford|79|492
8|crawley|75|498
8|crossroads|82|493
8|da gama park|76|499
8|da nova|210|501
8|dagbreek|75|499
8|dal josafat|98|480
8|dalmeida|209|500
8|dalsig|92|491
8|danabaai|206|501
8|danga|80|491
8|darling|75|467
8|de doorns|121|471
8|de grendel|81|487
8|de hoek|88|449
8|de hoop|206|477
8|de kelders|110|516
8|de meul|110|448
8|de novo|89|486
8|de rust|224|472
8|de waterkant|76|489
8|delft south|84|492
8|delville park|221|493
8|dennehof|107|495
8|diasstrand|209|499
8|diazville|58|452
8|dido valley|76|500
8|die barakke|259|490
8|die dam|121|525
8|die erwe|207|495
8|die hoek|238|491
8|die kelders|110|516
8|die rand|92|490
8|die vlug|247|485
8|diep river|78|494
8|dieprivier|78|495
8|diepwalle|246|491
8|donkergat|61|455
8|doordrift|77|494
8|doornrivier|166|486
8|doornriviervlei|161|488
8|doringbaai|70|403
8|drew|141|492
8|drieankerbaai|75|489
8|drift sands|105|481
8|droevlakte|183|504
8|droevlei|186|472
8|du toitskloof|102|481
8|duiwerivier|228|493
8|dunoon|81|485
8|durbanville|84|486
8|durbanville hills|84|487
8|dwarskersbos|69|439
8|dwarswegstrandoord|215|495
8|dysselsdorp|221|476
8|ebenhaeser|69|394
8|edgemead|80|488
8|edmonton|246|485
8|eendekuil|93|439
8|eersterivier|87|493
8|eikenhof|98|498
8|eindhoven|84|492
8|elandsbaai|73|424
8|elandsfontein|109|459
8|elgin|98|499
8|elim|124|517
8|elsenburg|91|487
8|elsiesrivier|82|490
8|endhoven|84|492
8|enduli|109|467
8|epping|81|490
8|epping forest|82|490
8|erica township|83|491
8|eselfontein|113|468
8|eseljag|225|485
8|eureka|82|490
8|eversdal|84|487
8|factreton|80|489
8|fairy glen|113|478
8|far forest|74|494
8|faure|88|494
8|fernwood|77|492
8|fisantekraal|87|484
8|fish hoek|76|498
8|fisherhaven|102|508
8|flat acres|74|497
8|foreshore|77|490
8|forest heights|87|493
8|franschhoek|101|489
8|franskraalstrand|111|518
8|fresnaye|75|490
8|friemersheim|210|491
8|gansbaai|110|517
8|garden route|241|495
8|garden village|79|490
8|gardens|76|490
8|gatesville|80|492
8|gaylee|86|492
8|geduld|133|485
8|geelwal|168|465
8|gelukshoop|138|492
8|genadendal|117|494
8|genasfontein|235|456
8|george|221|491
8|georgida|252|470
8|glen dirk|77|493
8|glen marine|76|500
8|glencairn|76|499
8|glencairn heights|76|499
8|glentana|216|495
8|goede hoop|96|477
8|goedgeloof|150|489
8|goedgemoed|133|481
8|goedverwag|86|446
8|good hope|75|497
8|goodwood|81|489
8|gordons bay|93|499
8|gordons camp|76|499
8|gouda|98|464
8|goudiniweg|108|518
8|goukamma|239|494
8|gouna|242|491
8|gouritzmond|200|507
8|graafwater|83|417
8|grabouw|98|499
8|grassy park|79|495
8|green point|76|489
8|greenhaven|212|495
8|greyton|119|495
8|groendal|101|489
8|groenfontein|110|456
8|groot brakrivier|213|495
8|groot matjiesfontein|80|350
8|groot silwermyn|76|497
8|groot zwaarmoed|114|467
8|grootfontein|68|452
8|grootrivier|115|468
8|grottobaai|73|473
8|guguletu|82|492
8|haarlem|253|482
8|hannskop|249|470
8|hanover park|80|493
8|happy valley|136|490
8|harare|85|495
8|harkerville|249|494
8|harmony|75|498
8|hartebeeskraal|97|483
8|hartebeesrivier|116|508
8|hartenbos|209|498
8|hawston|102|509
8|hazenjacht|220|474
8|heatherlands|221|491
8|heathfield|78|495
8|heidelberg|167|497
8|heiderand|209|501
8|heideveld|81|491
8|helderberg|91|494
8|helderstroom|110|496
8|hemel en aarde|104|510
8|hemelraad|196|493
8|herbertsdale|196|494
8|hermanus|105|510
8|hermanus heights|106|510
8|hermon|96|470
8|herold|221|487
8|herolds bay|219|495
8|heroldsbaai|219|495
8|het kruis|88|435
8|hexrivier|119|472
8|hiddingh|78|492
8|higgovale|75|490
8|high riding|75|497
8|highland home|235|490
8|hillrise|84|489
8|hoeko|182|472
8|hoekwil|227|492
8|hoheizen|83|488
8|hooikraal|85|458
8|hoopvol|207|477
8|hopefield|74|454
8|hornlee|244|495
8|hospital park|113|478
8|hot springs|246|468
8|hotagterklip|135|526
8|hou moed|99|487
8|houhoek|102|501
8|hout bay|74|494
8|hugenote|101|489
8|hunters home|244|496
8|idasvallei|93|490
8|ikwezi park|84|493
8|imhoffs gift|74|499
8|infanta|164|510
8|jacobs bay|57|451
8|jakkalsvlei|91|463
8|jamestown|92|492
8|johnsons post|199|505
8|jongensfontein|181|510
8|jonkersberg|213|490
8|jukfontein|132|444
8|kafferkop|249|493
8|kalbaskraal|84|475
8|kalkbaai|77|498
8|kalkoond|77|484
8|kammanassiedam|219|478
8|karatara settlement|235|490
8|karoetjieskop|56|377
8|karwyderskraal|104|508
8|katzenberg|80|474
8|kayamnandi|91|490
8|kenilworth|78|493
8|kenridge|84|487
8|kensington|79|489
8|kerkrand|205|477
8|keurboomsrivier|256|493
8|keurboomstrand|257|493
8|keurbos|123|471
8|keysers|237|481
8|khayelitsha|85|495
8|khayelitsha t3 v2|86|495
8|khayelitsha t3 v5|85|495
8|kilfinan|76|501
8|killarney gardens|80|486
8|kingfisher creek|234|494
8|kirstenhof|77|496
8|klaarstroom|224|465
8|klaasjagersberg|76|503
8|klapmuts|92|485
8|klawer|84|402
8|klein bergrivier|96|461
8|klein brakrivier|210|496
8|klein brakrivierstrand|210|497
8|klein drakenstein|98|482
8|klein silwermyn|76|498
8|klein slangkop|73|498
8|klein steenberg|76|496
8|kleinbaai|110|518
8|kleinberg|202|500
8|kleinmond|98|507
8|kleinplaat|229|487
8|kleinrivier|247|488
8|kleinstraat|130|468
8|kleinvlei|87|492
8|kleinvlei|210|492
8|klipdale|132|506
8|klipdrif|130|486
8|klipfontein|76|503
8|klipheuwel|86|481
8|klipheuwel|116|473
8|klipkraal|104|497
8|kliprand|86|353
8|knysna|242|494
8|koekenaap|72|391
8|koelfontein|56|377
8|kogelfontein|75|501
8|kommetjie|73|499
8|koningsrivier|128|489
8|kontiki|163|510
8|koo|128|480
8|koringberg|85|453
8|koude rivier|121|516
8|kraaifontein|87|487
8|kranshoek|251|497
8|kranshoek griekwa nedersetting|251|497
8|krigedam|241|474
8|kruiskloof|163|496
8|kruisrivier|201|470
8|kruisrivier|204|477
8|kruisvallei|247|488
8|kuils river|86|491
8|kurland|258|491
8|kwaggaskloofdam|114|483
8|kwanokuthula|252|495
8|kwanonqaba|208|500
8|kwanonqaba ext|208|500
8|kylemore|95|489
8|laaiplek|67|443
8|laaiplek|131|483
8|laatsrivier|126|478
8|ladismith|178|472
8|laingsburg|164|460
8|laingville|63|443
8|lake marina|102|507
8|lakeside|77|496
8|lamberts bay|72|415
8|langa|80|491
8|langebaan|62|456
8|langebaanweg|66|451
8|langkloof|113|496
8|languedoc|96|489
8|lansdowne|79|492
8|lappiesbaai|184|508
8|laudina|239|480
8|lavender hill|79|496
8|le roux|101|488
8|le souvenir|80|398
8|leeu gamka|204|443
8|leeuwbosch|239|491
8|leipoldtville|78|420
8|leisure isle|243|496
8|lentegeur|83|494
8|lepelfontein nedersetting|56|371
8|linkside|210|501
8|llandudno|73|493
8|loch venus|75|498
8|lochlynne|113|456
8|loevenstein|83|488
8|lopenderivier|232|471
8|lotus river|80|494
8|lutzville|73|393
8|lwandle|92|498
8|macassar|89|496
8|maitland|79|490
8|malan|96|476
8|malay quarter|76|490
8|malgas|154|505
8|malibu village|86|493
8|malkopvlei|93|507
8|malmesbury|87|471
8|mamre|78|473
8|mandalay|84|494
8|mandela park|85|495
8|manenberg|81|493
8|marconi beam|80|488
8|marina da gama|78|497
8|marionhof|246|468
8|matjiesfontein|154|461
8|matjieskloof|155|507
8|matjiesrivier|120|463
8|matjiesrivier|207|468
8|matroosfontein|82|491
8|mbekweni|96|480
8|mcgregor|127|491
8|meadowridge|77|494
8|meirings park|114|478
8|melkbosstrand|77|482
8|melkhoutfontein|184|506
8|melkhoutfontein|198|505
8|merweville|187|438
8|mfuleni|85|493
8|middelbosjesveld|121|489
8|middelplaas|175|467
8|middelplaas|225|473
8|middleton|114|502
8|mike|238|483
8|milnerton|79|488
8|mispah|97|502
8|mitchells plain|83|495
8|molen drift|218|491
8|molshoop|134|525
8|montagu|137|484
8|montague gardens|80|487
8|montana|104|469
8|montaque gardens|80|487
8|monte bertha|97|453
8|monte vista|81|488
8|monteray|74|494
8|moordkuil|117|483
8|moorreesburg|85|458
8|morelig|90|473
8|moreson|109|467
8|moreson|215|457
8|morning star|132|498
8|mossel bay|210|500
8|mosselrivier|107|510
8|mouille point|76|489
8|mowbray|78|491
8|muishondfontein|87|436
8|muiskop|176|506
8|muizenberg|78|497
8|murdoch valley|78|501
8|murraysburg|268|409
8|myburgh park|63|456
8|nacht wacht|137|517
8|napier|129|512
8|natures valley|261|492
8|nelspoort|241|415
8|nenta|243|472
8|neptunes corner|78|497
8|new crossroads|82|493
8|new horizons|253|495
8|new look|136|486
8|new sunnyside|210|500
8|newlands|77|492
8|newtons|227|491
8|newtown|97|480
8|newtown|103|464
8|nieuveld park|226|425
8|nieuwe drift|96|480
8|nissenville|179|472
8|noetsie|159|512
8|noetsie|245|496
8|noll|237|484
8|nomzamo|92|498
8|nooitgedacht|116|479
8|nooitgedacht|124|477
8|nooitgedacht|82|491
8|noordhoek|99|440
8|noordhoek|74|497
8|northern paarl|96|481
8|northpine|87|487
8|norwood|82|490
8|nuwedorp|75|467
8|nuweland|77|492
8|nuwerus|74|376
8|nuy|118|480
8|nuy valley|120|478
8|nyanga|82|492
8|oakdale|84|488
8|oakglen|85|488
8|oaklands|75|499
8|oatlands|77|501
8|observatory|78|490
8|ocean view|74|499
8|olkersia|116|461
8|onder papegaaiberg|91|490
8|onrus|103|510
8|ons rust|99|464
8|op die berg|108|453
8|orangezig|141|493
8|oranjezicht|76|491
8|ottery|79|494
8|ouda brug|98|500
8|oude bosch|96|506
8|oude raapkraal|77|496
8|oude scheur|119|480
8|oudekraal|74|492
8|oudekraalfontein|73|455
8|oudtshoorn|212|477
8|oukraal|107|498
8|oukraal|119|503
8|ouland|167|443
8|ouplass|149|508
8|outeniekwa|216|494
8|outside|74|498
8|paarden eiland|78|490
8|paardeneiland|78|490
8|paarl|96|482
8|pacaltsdorp|222|494
8|pampoenkraal|105|496
8|papendorp|69|398
8|papiesvlei|118|513
8|paradyskloof|92|492
8|parkwood|79|494
8|parow|83|489
8|parowvallei|83|489
8|paternoster|57|444
8|pearly beach|115|520
8|peerless park east|87|487
8|pelikan park|80|496
8|pella wc|80|474
8|penhill|87|493
8|phantom acres|240|493
8|philadelphia|82|479
8|philippi|81|493
8|philipsdale|117|478
8|phoenix|79|488
8|piketberg|88|448
8|pinegrove|119|491
8|pinelands|79|491
8|pineview|97|499
8|platdrift|162|475
8|plathuis|167|478
8|plattekloof|82|488
8|plattekloof glen|81|488
8|plettenberg bay|254|495
8|plumstead|78|494
8|pniel|96|489
8|port beaufort|162|509
8|porterville|97|453
8|portlands|83|495
8|prince albert|206|461
8|prince alfred hamlet|109|464
8|pringle bay|91|507
8|prinskraal|137|519
8|protea hoogte|86|488
8|proteaville|85|486
8|protem|136|504
8|raapkraal|77|496
8|rahloux|176|502
8|ravensmead|83|490
8|rawsonville|108|480
8|redelinghuys|80|430
8|reebok|211|496
8|remhoogte|127|507
8|restvale|241|414
8|retreat|78|495
8|rhebokskraal|131|492
8|rheenendal|239|491
8|riebeek kasteel|93|468
8|riebeek west|92|466
8|rietfontein|71|459
8|riethuiskraal|181|505
8|rietpoort|63|368
8|rietvlei number 1|140|486
8|riverlands|82|473
8|riversdale|178|497
8|riverside|93|499
8|riviersonderend|130|499
8|robertson|129|485
8|robertsvlei|100|490
8|rocklands|78|502
8|roggebaai|77|490
8|roggeveld|114|457
8|romansrivier|105|471
8|rondebosch|78|491
8|rondebosch east|79|492
8|rooidriffie|120|507
8|rooiels|90|505
8|rooiloop|233|471
8|rooirivier|234|474
8|rosebank|78|491
8|rosemoor|222|492
8|rosendal|80|486
8|rugby|79|489
8|ruitersbos|206|491
8|rusoord|231|482
8|ruyterwacht|81|490
8|rylands estate|80|492
8|saasveld|224|492
8|saint helena bay|62|442
8|saint james|78|498
8|saldanha|59|452
8|salt river|78|490
8|sanbona wildlife reserve|153|483
8|sand bay|104|510
8|sandbaai|104|510
8|sandberg|81|423
8|sanddrift|79|488
8|sandhills|117|473
8|sandhoogte|212|495
8|sandrivier|134|458
8|sarepta|85|490
8|saron|97|459
8|sauer|81|445
8|saxonsea|78|474
8|scarborough|75|501
8|scheepersrus|147|489
8|schoemanshoek|214|472
8|schoongezicht|84|485
8|schotschekloof|76|490
8|scottsville|86|487
8|sea point|75|490
8|seaforth|77|501
8|sedgefield|234|494
8|seweweekspoort|184|467
8|sheepwalk|230|484
8|shoebury heights|76|493
8|sidneyvale|83|491
8|silver sands|85|492
8|silver sands|93|508
8|silverglade|76|498
8|silverhurst|77|494
8|silvertown|80|491
8|simondium|95|486
8|simons town|77|501
8|sir lowrys pass|94|498
8|skerpenhevwel|119|484
8|skilpadgat|189|499
8|skipskop|148|516
8|slanghoek|105|478
8|slangrivier|164|499
8|snake park|97|500
8|somerset west|91|496
8|sonnendal|82|488
8|sonskyn|246|489
8|sonstraal|85|487
8|sonstraal heights|85|486
8|south africa|74|382
8|southfield|79|494
8|speelmansrivier|117|502
8|spes bona|126|456
8|spes bona|133|487
8|spitskop|147|506
8|springbok|80|477
8|square hill|78|496
8|st helena|193|474
8|standplaas|226|492
8|stanford|113|511
8|steelwater|82|481
8|steenberg|78|496
8|steenbras|91|501
8|stellenberg|85|487
8|stellenbosch|92|490
8|stellenbosch central|91|490
8|stellenbosch nu|89|493
8|stilbaai|184|508
8|stilbaai oos|184|508
8|stilbaai wes|184|509
8|stockville|137|487
8|stompneusbaai|60|441
8|stormsvlei|136|496
8|strand|91|497
8|strandfontein|70|401
8|strandfontein|81|496
8|strandskloof|113|517
8|struisbaai|135|526
8|suider paarl|96|483
8|suiderkruis|213|495
8|sun valley|75|498
8|sunny seas|96|508
8|sunnyacres|75|498
8|sunnycroft|75|498
8|sunnyside|80|492
8|sunset beach|79|487
8|surrey estates|81|492
8|suurbraak|156|493
8|swartklip|86|496
8|swartwater|71|463
8|sweet valley|77|495
8|swellendam|149|494
8|swiss farm|101|490
8|table view|79|486
8|tafelsig|84|495
8|tahiti|70|392
8|takkap|125|492
8|tamboerskloof|76|490
8|tankwa padstal|125|447
8|tergniet|212|496
8|tesselaarsdal|116|507
8|the boulders|77|501
8|the crags|258|491
8|the homestead|87|493
8|the island|213|495
8|the lakes|75|498
8|theerivier|100|444
8|thembalethu|222|493
8|thornton|80|490
8|three anchor bay|75|489
8|tokai|77|496
8|touwsrivier|134|466
8|townsend estate|80|489
8|tulbagh|102|464
8|tulbaghweg|101|465
8|tweefontein|116|477
8|tyger valley|84|488
8|tygerberg hills|83|488
8|uilenkraal|114|516
8|uilkraalmond|112|518
8|uitkoms|109|463
8|uitsig|83|490
8|uitvlugt|93|398
8|uniondale|245|479
8|van riebeeckstrand|77|481
8|van wyksdorp|185|483
8|vanrhynsdorp|88|395
8|varkieskloof|221|475
8|vasco|81|489
8|velddrif|67|443
8|vergelegen|93|496
8|vergesig|84|486
8|vermaaklikheid|170|506
8|vermont|102|510
8|vetkoekheuwel|83|473
8|victor verster|97|486
8|victoria bay|225|493
8|victoria merge|85|494
8|victory hill|86|489
8|vierlanden|85|485
8|viljoenshof|122|520
8|villiersdorp|108|493
8|vishoek|76|499
8|vissershok|81|484
8|vlakteplaas|230|472
8|vleesbaai|202|505
8|vleiland|175|467
8|vleirivier|201|477
8|vleiview|113|503
8|vlottenburg|90|491
8|voelklip|107|510
8|volmoed|208|479
8|voorbaai|209|499
8|voorsorg|108|448
8|voorspoed|125|483
8|vredehoek|76|491
8|vredekloof|86|487
8|vredenburg|61|448
8|vredendal|79|397
8|vredendal|104|502
8|vyeboom|101|496
8|vyekraal|253|497
8|vygeboom|84|487
8|vyversrus|174|474
8|warmwaterberg|165|483
8|wattle park|75|497
8|waverley|105|469
8|welgelee|86|487
8|welgelegen|81|488
8|welgemoed|83|488
8|wellington|97|478
8|weltevrede|72|393
8|weltevrede|121|484
8|weltevreden|97|500
8|weltevreden|91|498
8|weltevreden valley|82|494
8|weltevreder|73|499
8|welton|79|493
8|wemmershoek|99|488
8|werda|118|473
8|wesbank|86|471
8|wesbank|86|493
8|wesbank|212|476
8|west beach|78|485
8|west point|62|442
8|westford bridge|240|494
8|westlake|77|496
8|wiesiesdraai|100|489
8|wilderness|225|493
8|wilderness|226|493
8|wildeschutsbrand|76|501
8|wilgerhof|114|484
8|windermere|80|489
8|windhoek|193|474
8|windmeul|94|480
8|windsor park|86|487
8|witsand|163|509
8|wittebome|76|494
8|wittedrif|253|493
8|witwater|86|448
8|wolseley|104|469
8|wolwenkloof|104|477
8|woodlands|82|494
8|woodstock|77|490
8|woodville|229|490
8|worcester|113|478
8|worcester nu|114|477
8|wuppertal|105|422
8|wydgelee|149|508
8|wynberg|75|492
8|wynberg|78|493
8|wynberg hill|77|492
8|wyndover|79|492
8|xolweni|243|494
8|ysterplaat|79|489
8|yzerfontein|67|466
8|zebra|216|483
8|zoar|185|472
8|zonnekus|79|488
8|zonquasdrift|96|466
8|zout kuil|139|473
8|zweletemba|115|479
8|zwelihle|105|511
`;
