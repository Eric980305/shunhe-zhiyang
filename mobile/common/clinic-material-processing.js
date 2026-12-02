// Educational production processes, separate from case facts and home decoction.
const t = (zh, en) => ({ zh, en })
const CQ = 'https://yaojianju.cq.gov.cn/zwgk_n2104/zfxxgkml/zcwjn2104/qtwjn2104/202204/P020260413393281388935.pdf'
const NATIONAL = 'https://mpa.jl.gov.cn/zxfw_84842/gsgg/ypzcgsgg/202607/t20260727_9670879.html'
export const PROCESSING_INTRO = t('炮制，是把原药材经过净制、洗润、切制，或炒、炙、蒸、煮等加工，制成所需饮片。洗、切也属于炮制，并不是每味药都要炒，也不是把所有方法都做一遍。', 'Processing turns medicinal materials into the required dispensing forms through cleaning, moistening, cutting or methods such as roasting, steaming and boiling. Cleaning and cutting also count; not every ingredient is roasted or put through every method.')
export const PROCESSING_BOUNDARY = t('下列展示药材到饮片的专业工序；煎前处理另列。原案未写清的品规不替它选定，实际以药袋执行标准为准。', 'The processes below explain professional production of medicinal slices. Before-boiling handling is listed separately. An unspecified form in the case is not selected for it; the dispensing label identifies the actual standard.')
export const PROCESSING_REFERENCE = { title: t('广东药监科普 · 炮制方法与辅料', 'Guangdong drug administration · processing methods and aids'), url: 'https://www.anan.gov.cn/anan/mrkpnew/202405/eb3a904949a14daa914358be40016e74.shtml' }
export const PROCESSING_METHODS = [
 { id: 'clean', name: t('净制', 'Cleaning'), body: t('挑、筛、刷、去皮去核等，去除杂质和非药用部分。不同药材选择不同操作，不都需要水洗。', 'Pick, sieve, brush or remove non-medicinal parts. The operations depend on the material; not everything is washed in water.') },
 { id: 'wash', name: t('洗、润', 'Wash / moisten'), body: t('洗去附着物；润是让水分均匀进入，使质地适合切制。不是把药房已经配好的饮片反复漂洗。', 'Washing removes adhering matter. Moistening softens material evenly for cutting. This is different from repeatedly rinsing already dispensed slices.') },
 { id: 'cut', name: t('切制', 'Cutting'), body: t('按各品种规定切片、段、丝或块，再及时干燥；形状和厚薄随药材而异。', 'Cut into the prescribed slices, sections, shreds or blocks, then dry promptly. Shape and thickness depend on the material.') },
 { id: 'fry', name: t('炒', 'Roasting'), body: t('清炒不加辅料；麸炒、土炒、砂烫等借助规定辅料传热。炒黄、炒焦、炒炭的终点不同，不能互换。', 'Dry roasting uses no aid; bran, earth and sand processes use specified solid aids. Yellow-roasted, scorched and charred forms have different endpoints.') },
 { id: 'zhi', name: t('炙', 'Liquid-aid processing'), body: t('用规定的液体辅料与净药材拌润、加热，使辅料吸收并达到规定程度；不是普通炒菜，也不是临煎时加调料。', 'Mix the material with the prescribed liquid aid and heat to its specified endpoint. It is not cooking food or adding a condiment to a decoction.') },
 { id: 'steam', name: t('蒸', 'Steaming'), body: t('利用水蒸气或配合规定辅料蒸到要求的程度；例如软化后切制，或制成另一种炮制品。不能一概称为九蒸九晒。', 'Steam, with or without specified aids, to soften a material or produce a particular processed form. Repeated nine-cycle processing is not a universal rule.') },
 { id: 'boil', name: t('煮', 'Processing by boiling'), body: t('药材按规范与水或辅料液煮至规定程度，再进行后续处理。这是制作饮片，区别于把一剂药煎成药汤。', 'Boil the material with water or an aid solution during production, then finish processing. This differs from decocting a prescribed set for administration.') },
 { id: 'calcine', name: t('煅', 'Calcining'), body: t('对适合的矿物、贝壳等按规定强热处理，有时再淬，使质地或性质改变。药名未注明煅，不能自行把生品烧成煅品。', 'Strong heating, sometimes followed by quenching, changes selected mineral or shell materials. An unmarked material must not automatically be changed to its calcined form.') },
 { id: 'vinegar', name: t('醋制、醋炙', 'Vinegar processing'), body: t('醋制是用醋加工的总称；醋炙通常先拌醋闷润，再炒干。部分品种另有醋蒸、醋煮法，需看该品种标准。', 'Vinegar processing is a broad term. Vinegar stir-processing usually moistens the material with vinegar before heating dry; particular standards may instead use steaming or boiling.') },
 { id: 'honey', name: t('蜜制、蜜炙', 'Honey processing'), body: t('常见蜜炙以炼蜜拌匀、闷润，再加热到规定色泽和干湿程度。所用蜜及终点有标准，不是往药汤里兑蜂蜜。', 'Honey stir-processing uses prepared honey, moistening and heating to the specified colour and moisture endpoint. It is not honey added to the finished drink.') },
 { id: 'wine', name: t('酒炙、酒制', 'Wine processing'), body: t('按品种用规定酒液拌润后炒、蒸或炖；酒炙、酒蒸并非同一个工序。原药名没有酒字，不据此自动改成酒制品。', 'A specified wine is used before heating, steaming or stewing. These are distinct processes; an unmarked ingredient is not automatically a wine-processed form.') },
 { id: 'salt', name: t('盐炙、盐制', 'Salt processing'), body: t('常见盐炙用规定食盐水拌润，再炒到要求的程度；盐制还可能有其他规定工艺。不是在煎药锅中加盐。', 'Salt stir-processing commonly moistens material with a specified salt solution before heating; other salt processes follow their own standards. It is not salt added to the decoction.') },
 { id: 'ginger', name: t('姜炙', 'Ginger processing'), body: t('以姜汁等规定姜辅料拌润、加热；例如姜厚朴。姜半夏还涉及其他辅料与专门工序，不能概括为加生姜炒一下。', 'Use the specified ginger preparation for moistening and heating, as in ginger-processed Hou Po. Ginger Ban Xia requires additional aids and a dedicated process.') },
 { id: 'oil', name: t('油炙', 'Oil processing'), body: t('以规定油脂拌药加热，例如羊脂油加工淫羊藿。油脂种类及用法依品种标准，不是所有药材都用油炒。', 'Heat with the oil or fat specified for the material, such as sheep fat for Yin Yang Huo. The aid and method are material-specific; oil is not used for every herb.') }
]

// PDF page numbers are the actual PDF page, not the printed book pagination.
const pages = {"木香":244,"砂仁":291,"党参":83,"白术":29,"茯苓":107,"半夏":35,"陈皮":52,"厚朴":149,"苍术":44,"藿香":166,"海螵蛸":135,"干姜":112,"甘草":114,"柴胡":48,"当归":83,"白芍":25,"薄荷":41,"枳壳":395,"远志":386,"山药":294,"黄连":162,"枳实":396,"竹茹":403,"女贞子":253,"墨旱莲":238,"肉桂":279,"首乌藤":310,"谷芽":123,"麦芽":228,"合欢皮":138,"生姜":303,"大枣":79,"黄芪":163,"山茱萸":297,"川芎":65,"钩藤":120,"天麻":322,"南沙参":247,"北沙参":38,"麦冬":228,"石斛":305,"玉竹":383,"黄精":161,"天花粉":321,"枸杞子":121,"香附":350,"升麻":302,"地肤子":86,"白鲜皮":28,"苦参":189,"土茯苓":329,"酸枣仁":316,"白扁豆":19,"芡实":264,"薏苡仁":374,"防风":101,"小茴香":354,"蒲黄":259,"五灵脂":341,"乌药":336,"艾叶":16,"郁金":384,"知母":393,"三七":285,"龙眼肉":209,"吴茱萸":337,"丹参":80}
const national = { 木香:'木香',茯苓:'茯苓',陈皮:'陈皮',厚朴:'厚朴',广藿香:'广藿香',北沙参:'北沙参',川芎:'川芎',小茴香:'小茴香',酸枣仁:'酸枣仁',炒扁豆:'炒白扁豆',山茱萸:'山萸肉' }
const profiles = Object.create(null)
function entry(name, sourceKey, method, stagesZh, stagesEn, detailZh, detailEn, extra = {}) {
 const zh = stagesZh.split('|'), en = stagesEn.split('|')
 const nationalName = national[name]
 const sources = nationalName ? [{ title: t('国家炮制规范 · ' + nationalName, 'National medicinal-slice processing standard'), url: NATIONAL, document: nationalName + '附件.pdf', section: '【炮制】' }] : [{ title: t('重庆药监局 · ' + sourceKey + '条工序参考', 'Chongqing drug administration · material processing entry'), url: CQ + '#page=' + pages[sourceKey], document: 'PDF第' + pages[sourceKey] + '页', section: '【炮制】' }]
 profiles[name] = { name, method, summary: t(zh.join(' · '), en.join(' · ')), stages: zh.map((value,index) => t(value,en[index])), detail: t(detailZh,detailEn), sources, verified: true, ...extra }
}
const notice = (zh,en) => ({ notice: t(zh,en), needsConfirmation: true })
entry('木香','木香','cut','净选分档|洗润闷透|切厚片|低温干燥','Sort|Wash and moisten|Cut thick slices|Dry gently','根类药材先净选并按大小分档，洗后闷润至适合切制，切成厚片，低温干燥并筛去碎屑。这里介绍木香片，不改成煨木香。','Sort the roots by size, wash and moisten evenly, cut thick slices, dry at low temperature and sieve off fragments. This describes ordinary slices, not the separately prepared Wei Mu Xiang.')
entry('砂仁','砂仁','clean','净选|捣开果实|去壳取仁','Clean|Crack fruit|Remove shell','清除杂质，完整果实临用捣开、去壳取种子团；已经给付种子团的，不重复去壳。砂仁与盐砂仁是不同规格。','Clean whole fruits, crack them shortly before use and remove the shell to obtain the seed mass. Already dispensed seed masses need no repeated shelling. Salt-processed Sha Ren is a distinct form.')
entry('党参','党参','cut','除杂去芦|淋洗|切厚片或段|干燥','Remove impurities|Rinse|Slice or section|Dry','除去杂质和残留芦头，淋洗后制成厚片或段并干燥。米炒、土炒党参需另有加工，不能只凭“党参”二字认定。','Remove impurities and residual root heads, rinse, cut thick slices or sections and dry. Rice-roasted and earth-roasted forms require additional processing and are not inferred from this name.')
entry('白术','白术','cut','净选洗净|润透|切厚片|干燥','Clean and wash|Moisten|Cut thick slices|Dry','普通白术片以根茎净选、洗润后切厚片，再干燥；这与加入麦麸或土炒制是两段不同工序。','Ordinary Bai Zhu rhizome slices are cleaned, washed, softened, cut thick and dried. Roasting with bran or earth is a separate additional process.')
entry('生白术','白术','cut','净选洗净|润透|切厚片|干燥','Clean and wash|Moisten|Cut thick slices|Dry','“生”不是刚从地里挖出的白术，而是净制、切制、干燥后的未炒饮片。本案明确写生白术，保留这一规格。','Raw here means cleaned, sliced and dried medicinal material without roasting, not a freshly dug plant. This case explicitly specifies that form.')
entry('茯苓','茯苓','steam','浸洗润软|稍蒸去皮|切块或厚片|干燥筛屑','Soak and wash|Steam briefly and peel|Cut blocks or slices|Dry and sieve','茯苓个浸泡、洗净、润软后稍蒸，及时去外皮，再切方块或厚片并干燥；若原料已经是茯苓块或片，则净选、筛去灰屑。','Soak, wash and soften whole Fu Ling, steam briefly, remove the outer skin, cut blocks or thick slices and dry. Existing blocks or slices instead need cleaning and sieving.')
entry('半夏','半夏','zhi','核对品规|按对应规范加工|检验合格','Identify form|Apply its dedicated process|Quality testing','原案仅写半夏，不能确定是清半夏、姜半夏或法半夏。三者加工不同，下面列出工艺区别；不是把这些工序连着做。','The record does not identify Qing, Jiang or Fa Ban Xia. Their distinct production routes are shown below; they are alternatives, not consecutive operations.',{ ...notice('半夏生品有毒、刺激性强；需专业炮制和质量检验，不能靠尝麻判断合格。','Raw Ban Xia is toxic and strongly irritating. Professional processing and quality testing are required; tasting for numbness is not a home quality test.'),variants:[
 { name:t('清半夏','Qing Ban Xia'),body:t('净半夏分档 → 按规范用白矾液处理 → 洗净、切片、干燥。','Sort cleaned tubers, treat with the prescribed alum solution, then wash, slice and dry.') },
 { name:t('姜半夏','Jiang Ban Xia'),body:t('净半夏浸透 → 与规定姜液、白矾共煮 → 晾、切片、干燥。','Soak cleaned tubers, boil with the prescribed ginger preparation and alum, then partially dry, slice and dry.') },
 { name:t('法半夏','Fa Ban Xia'),body:t('净半夏浸透 → 甘草石灰液按规范处理 → 洗净、干燥并检验。','Soak cleaned tubers, treat with the prescribed licorice-and-lime preparation, then wash, dry and test.') }
 ]})
entry('法夏','半夏','zhi','净半夏分档|浸透|甘草石灰液处理|洗净干燥检验','Sort cleaned tubers|Soak through|Licorice and lime processing|Wash, dry and test','法夏即法半夏。一种规范路线是净半夏分档浸透，再以规定甘草石灰液处理，洗净干燥并检验；与姜半夏的姜矾共煮工艺不同。','Fa Xia means Fa Ban Xia. One specified route sorts and soaks cleaned tubers, treats them with the prescribed licorice-and-lime preparation, then washes, dries and tests them. It differs from the ginger-and-alum boiling route.',{notice:t('专业减毒炮制，需控制辅料与终点并检验；不可自行用生半夏照着加工。','This is a professional toxicity-reduction process with controlled aids, endpoints and testing; raw Ban Xia is not for home processing.')})
entry('陈皮','陈皮','cut','净选|喷淋润透|切丝|低温干燥','Clean|Spray and moisten|Cut shreds|Dry gently','干燥成熟果皮先净选，喷淋水润透，切丝后低温干燥，筛去碎屑。不把新鲜橘皮直接当作同一种饮片。','Clean the dried mature peel, spray and moisten, cut shreds, dry at low temperature and sieve off fragments. Fresh kitchen peel is not treated as the same medicinal material.')
entry('厚朴','厚朴','cut','刮粗皮|洗润|切宽丝|干燥','Scrape coarse bark|Wash and moisten|Cut wide shreds|Dry','先刮去外层粗皮，洗净、润透，再切宽丝并干燥。姜厚朴还要加姜汁炙制；原案仅写厚朴，不自动加上姜炙。','Scrape off coarse outer bark, wash, moisten, cut wide shreds and dry. Ginger-processed Hou Po requires an additional ginger process, which is not inferred from the unmarked name.')
entry('苍术','苍术','cut','净选洗净|润透|切厚片|干燥','Clean and wash|Moisten|Cut thick slices|Dry','苍术根茎净选、洗润后切厚片、干燥。麸炒苍术另用麦麸传热炒制，不能把普通片与麸炒片混为一谈。','Clean and moisten the rhizomes, cut thick slices and dry. Bran-roasted Cang Zhu undergoes another process and is a distinct form.')
entry('藿香','藿香','cut','核对基原|净选|分别切制|干燥','Confirm identity|Clean|Cut appropriately|Dry','原案只写藿香。藿香可按其标准净选、淋润、切段、干燥；若实际给付广藿香，新国家规范要求茎叶分别处理，不能混用一套细节。','The record gives no precise botanical identity. Huo Xiang is cleaned, moistened, cut and dried under its own standard; Guang Huo Xiang has a distinct stem-and-leaf process.',{...notice('藿香与广藿香的基原、执行标准须按药袋核对。','Confirm Huo Xiang versus Guang Huo Xiang and the applicable standard on the label.'),variants:[{name:t('广藿香的工序','Guang Huo Xiang process'),body:t('先抖下叶、筛净另放；茎洗润、切段，晒干或低温干燥，最后与叶混匀。','Separate and sieve leaves; wash, soften, section and gently dry the stems, then mix the leaves back in.')}],sources:[{title:t('国家炮制规范 · 广藿香','National processing standard · Guang Huo Xiang'),url:NATIONAL,document:'广藿香附件.pdf'},{title:t('重庆药监局 · 藿香条','Chongqing drug administration · Huo Xiang'),url:CQ+'#page='+pages['藿香']}]})
entry('海螵蛸','海螵蛸','clean','净选洗净|干燥|去硬壳|砸小块','Clean and wash|Dry|Remove hard shell|Break into pieces','洗去杂质、干燥，去硬壳后砸成小块，便于配药。它不是一见到贝壳类就必须煅烧；煅海螵蛸是另外的品规。','Clean and dry the material, remove the hard shell and break into small pieces. Shell-like material is not automatically calcined; a calcined form is a different specification.')
entry('炮姜','干姜','fry','净干姜|热砂烫制|鼓起呈棕褐|筛砂放凉','Clean dried ginger|Heat in hot sand|Puff and brown|Sieve sand and cool','用洁净热砂传热并翻动，使干姜鼓起、表面转棕褐色，再取出筛去砂、放凉。与切姜片或把干姜炒成姜炭不同。','Use clean heated sand as the heat-transfer aid, turning the dried ginger until it puffs and its surface becomes brown; remove, sieve off sand and cool. This differs from slicing ginger or making ginger charcoal.')
entry('甘草','甘草','cut','净选洗净|润透|切厚片|干燥','Clean and wash|Moisten|Cut thick slices|Dry','甘草根和根茎净选、洗润后切厚片、干燥。蜜炙是另一个工序；普通甘草名下不自动添加蜂蜜。','Clean and moisten the roots and rhizomes, cut thick slices and dry. Honey processing is an additional operation, not automatically included under the unmarked name.')
entry('生甘草','甘草','cut','净选洗净|润透|切厚片|干燥','Clean and wash|Moisten|Cut thick slices|Dry','本案明确写生甘草：洗润、切片、干燥后作为生用饮片，不再改成蜜炙甘草。','This case explicitly specifies unroasted Gan Cao slices: clean, moisten, slice and dry without changing them to the honey-processed form.')
entry('柴胡','柴胡','cut','去残茎杂质|洗润|切片|干燥','Remove stem remains|Wash and moisten|Slice|Dry','去掉残茎与杂质，洗净、润透后切片、干燥。醋柴胡需另外拌醋、闷润、炒制，本条不替原案加上醋制。','Remove residual stems and impurities, wash, soften, slice and dry. Vinegar Chai Hu needs an additional vinegar-moistening and heating process.')
entry('当归','当归','cut','净选洗净|润透|切片|干燥','Clean and wash|Moisten|Slice|Dry','当归根净选、洗润后切片并干燥。酒当归还需酒制，原案未注明酒时不自动套用。','Clean, wash, moisten, slice and dry the roots. Wine-processed Dang Gui is an additional form and is not inferred from this record.')
entry('白芍','白芍','cut','净选分档|洗润|切薄片|干燥','Sort and clean|Wash and moisten|Cut thin slices|Dry','以白芍药材为起点，分开大小，洗净润透，切薄片干燥。普通白芍片、炒白芍和酒白芍不是同一规格。','Starting from Bai Shao medicinal material, sort by size, wash and soften, cut thin slices and dry. Ordinary, roasted and wine-processed forms are distinct.')
entry('薄荷','薄荷','cut','去老梗|略喷水润|切短段|低温干燥','Remove old stems|Moisten lightly|Cut short sections|Dry gently','剔去老梗和杂质，略喷清水使适合切制，切短段后及时低温干燥，减少芳香成分损失。','Remove old stems and impurities, lightly moisten, cut short sections and dry promptly at low temperature to limit loss of aromatic constituents.')
entry('枳壳','枳壳','cut','净选洗润|切薄片|干燥|筛落瓤核','Clean and moisten|Cut thin slices|Dry|Sieve loose pith and seeds','果实药材洗润后切薄片，干燥并筛去碎落瓤核。麸炒枳壳需在此基础上按标准再炒制。','Wash and soften the medicinal fruit, cut thin slices, dry and sieve off loose pith and seeds. Bran roasting is an additional process.')
entry('远志','远志','cut','净选洗润|切段|干燥|筛屑','Clean and moisten|Cut sections|Dry|Sieve fragments','普通远志按标准净选、洗润、切段、干燥。制远志另有甘草汁煮制等工艺，原案仅写远志，需核对实付品规。','Ordinary Yuan Zhi is cleaned, washed, softened, sectioned and dried. Zhi Yuan Zhi has further processing with licorice preparation; confirm the dispensed form rather than inferring it.')
entry('炒山药','山药','fry','净山药片|按品规炒制|去辅料|放凉','Clean slices|Roast to the named form|Remove aid|Cool','本案只写“炒山药”，未写清炒、麸炒或土炒。麸炒以麦麸传热使山药片呈淡棕黄色；土炒使用规定土辅料至土黄色。所用方法须看实付标签。','The case says roasted Shan Yao without specifying dry, bran or earth processing. Bran processing produces light brown-yellow slices; earth processing uses the specified earth aid. The actual label identifies the method.',notice('保留“炒山药”原名，不把它直接改写成麸炒山药或土炒山药。','Keep the recorded name without automatically choosing the bran- or earth-roasted specification.'))
entry('黄连','黄连','cut','净选|润透|切薄片或捣碎|晾干','Clean|Moisten|Slice thinly or crush|Dry','黄连药材净选、润透后切薄片并晾干，或按规格临用捣碎。酒黄连、姜黄连、萸黄连需各自的辅料加工。','Clean and soften Huang Lian, cut thin slices and dry, or crush shortly before use where specified. Wine, ginger and Wu Zhu Yu processing are distinct additional routes.')
entry('枳实','枳实','cut','净选洗净|润透|切薄片|干燥','Clean and wash|Moisten|Cut thin slices|Dry','幼果药材净选、洗润，切成薄片并干燥。不能把名称相近的枳壳或麸炒枳实当作同一规格。','Clean and wash the immature fruit material, moisten, cut thin slices and dry. Zhi Ke and bran-roasted Zhi Shi are different materials or forms.')
entry('淡竹茹','竹茹','clean','净选|除硬皮|切段或揉团','Clean|Remove hard bark|Section or form small balls','竹茹净选，除杂和硬皮后切段或揉成小团。本案“淡竹茹”不等同另加姜汁炙成的姜竹茹。','Clean bamboo shavings, remove impurities and hard outer parts, then section or form small balls. This recorded form is not automatically ginger-processed Zhu Ru.')
entry('女贞子','女贞子','clean','净选|洗净|干燥','Clean|Wash|Dry','净选果实、洗净干燥。酒女贞子还要酒蒸或酒炖；原案未写酒，不能把普通果实直接解释成酒制。','Clean, wash and dry the fruit. Wine-processed Nu Zhen Zi requires further steaming or stewing with wine and is not inferred from the record.')
entry('旱莲草','墨旱莲','cut','去泥杂残根|略洗|切段|干燥','Remove soil and roots|Rinse briefly|Cut sections|Dry','旱莲草按墨旱莲条理解：去泥沙、残根及杂质，略洗后切段干燥；不是墨旱莲炭。','Read Han Lian Cao under Mo Han Lian: remove soil, residual roots and impurities, rinse briefly, section and dry. This is distinct from its charred form.')
entry('肉桂','肉桂','clean','净选|去粗皮|临用砸碎','Clean|Remove coarse bark|Crush before use','去除杂质及粗皮，保留药用桂皮部分，按要求临用砸碎。不把它换成桂枝，也不额外加酒盐。','Remove impurities and coarse outer bark, retaining medicinal cinnamon bark; crush before use where specified. Do not substitute Gui Zhi or add wine or salt processing.')
entry('夜交藤','首乌藤','cut','去残叶杂质|洗净|切段|干燥','Remove leaves and impurities|Wash|Section|Dry','夜交藤即首乌藤，药用藤茎；去残叶杂质、洗净切段干燥。它不是何首乌块根，不套用黑豆汁制何首乌的工艺。','Ye Jiao Teng is Shou Wu Teng, the vine stem. Remove leaf remains and impurities, wash, section and dry. It is not the root He Shou Wu and does not inherit its black-bean processing.')
entry('谷芽','谷芽','clean','谷粒发芽成药材|干燥|净选','Germinate grain material|Dry|Clean','发芽属于炮制方法之一：谷粒经规定发芽、干燥形成谷芽药材，调剂前净选。炒谷芽、焦谷芽还要另行炒制，本案未加炒、焦字。','Germination is itself a processing method: the grain is germinated and dried to form Gu Ya, then cleaned for dispensing. Roasted and scorched forms require another process.')
entry('麦芽','麦芽','clean','大麦发芽|干燥|净选筛屑','Germinate barley|Dry|Clean and sieve','大麦按规定发芽后干燥，成为麦芽；净选、筛去灰屑后供配药。生麦芽、炒麦芽、焦麦芽的加工不同。','Barley is germinated and dried to make Mai Ya, then cleaned and sieved. Unroasted, roasted and scorched forms have different processing.')
entry('合欢皮','合欢皮','cut','净选洗净|润透|切丝或块片|干燥','Clean and wash|Moisten|Cut shreds or pieces|Dry','树皮药材净选、洗净、润透，切丝或块片后干燥。不是合欢花，也无需默认蜜炙。','Clean, wash and soften the medicinal bark, cut shreds or pieces and dry. It is distinct from He Huan Hua and is not automatically honey-processed.')
entry('生姜','生姜','cut','去杂洗净|临用切厚片或捣破','Clean and wash|Slice thickly or crush before use','使用鲜姜，洗净后按原方片数切厚片或按标识捣破；不把它先晒成干姜，更不砂烫成炮姜。','Use fresh ginger: clean and wash, then cut the recorded number of thick slices or crush as labelled. Do not first dry it into Gan Jiang or sand-process it into Pao Jiang.')
entry('红枣','大枣','clean','拣去霉烂果|洗净干燥|临用破开','Reject spoiled fruit|Wash and dry|Split before use','按大枣条净选，去除霉烂果及杂质、洗净干燥；用时按规格破开或去核。原案枚数仍按枚计。','Read under Da Zao: reject spoiled fruits and impurities, wash and dry, then split or remove stones as specified. Preserve the recorded fruit count.')
entry('黄芪','黄芪','cut','净选洗净|润透|斜切厚片|干燥','Clean and wash|Moisten|Cut thick oblique slices|Dry','根类药材净选、洗润后斜切厚片并干燥。炙黄芪需另加炼蜜加工，本案不擅自改成蜜炙品。','Clean, wash and soften the root, cut thick oblique slices and dry. Honey-processed Huang Qi requires an additional operation not inferred here.')
entry('炒白术','白术','fry','净白术片|核对炒法|加热翻炒|筛净放凉','Clean slices|Confirm roasting form|Heat and turn|Sieve and cool','原案确认炒制，但没注明麸炒或土炒。麸炒用规定麦麸传热，炒至黄棕并显香后筛去麸皮；土炒用规定土辅料传热，筛去余土。','Roasting is recorded, but the bran or earth method is unspecified. Bran processing heats and turns slices until brown-yellow and aromatic, then sieves off the bran; earth processing uses its specified solid aid.',{...notice('不把“炒白术”自动判作某一种辅料炒法；需核对饮片标签。','Do not automatically select a particular roasting aid from this name; confirm the dispensing label.')})
entry('山茱萸','山茱萸','clean','净选果肉|去残核杂质|筛去灰屑','Clean fruit flesh|Remove stone remains|Sieve','山萸肉重点是保留果肉，除残留果核、果梗等杂质并筛净。酒山茱萸另外酒蒸或酒炖，不与普通果肉混同。','Retain the medicinal fruit flesh, remove remaining stones and other impurities, and sieve. Wine steaming or stewing produces a separate form.')
entry('川芎','川芎','cut','净选分档|洗润|切厚片|低温干燥','Sort and clean|Wash and moisten|Cut thick slices|Dry gently','按国家炮制规范，净选、大小分档，洗润后切厚片，低温干燥并筛屑；不把其他地方规范的片型直接当作本案实物。','The national process sorts, cleans and moistens the rhizomes, cuts thick slices, dries at low temperature and sieves fragments. A different local cut is not asserted to be the case’s actual supplied material.')
entry('钩藤','钩藤','cut','去杂及老茎|淋润|切段|干燥','Remove old stems|Moisten|Section|Dry','保留药用带钩茎枝，去除老茎及杂质，淋润、切段、干燥。是否后下属于煎法，另看处方标识。','Keep the medicinal hooked stem portions, remove old stems and impurities, moisten, section and dry. Late addition is a separate decoction instruction.')
entry('天麻','天麻','cut','洗净|润软或蒸软|切薄片|干燥','Wash|Moisten or steam-soften|Cut thin slices|Dry','天麻药材洗净、润软，或按标准蒸软后趁软切薄片，再干燥；不是把所有药材都套用相同浸泡时间。','Wash Tian Ma, soften by moistening or the specified steaming route, cut thin slices while soft and dry. A single soaking duration does not apply to all materials.')
entry('沙参','南沙参','cut','先分南北沙参|按各自标准切制|干燥','Identify Nan or Bei Sha Shen|Cut under its standard|Dry','“沙参”还需分清南沙参、北沙参，来源不同。南沙参去根茎、洗润、切厚片、干燥；北沙参去残茎杂质、略润、切段、干燥。','Nan and Bei Sha Shen are different botanical materials. Nan Sha Shen is cleaned of rhizome remains, washed, moistened, cut thick and dried; Bei Sha Shen is cleaned of stem remains, lightly moistened, sectioned and dried.',{...notice('原案只写沙参，先核对实际基原，不替原案任选南、北沙参。','The case does not identify Nan versus Bei Sha Shen; confirm the dispensed identity.'),sources:[{title:t('重庆药监局 · 南沙参条','Chongqing processing reference · Nan Sha Shen'),url:CQ+'#page='+pages['南沙参']},{title:t('国家炮制规范 · 北沙参','National processing standard · Bei Sha Shen'),url:NATIONAL,document:'北沙参附件.pdf'}]})
entry('麦冬','麦冬','clean','净选洗净|润透|轧扁|干燥','Clean and wash|Moisten|Flatten|Dry','按所列工序，麦冬净选、洗净、润透后轧扁、干燥。不一概要求去心或改成朱麦冬等其他规格。','The cited route cleans, washes, moistens and flattens Mai Dong before drying. Removing the core or selecting another processed form is not made a universal rule.')
entry('石斛','石斛','cut','去残根|洗净|切段|干品再干燥','Remove root remains|Wash|Section|Dry the dried form','干石斛去残根、洗净、切段并干燥；鲜石斛洗净切段即可按鲜品规格使用。原案未注明鲜品，不把鲜、干重量互换。','Dried Shi Hu is cleaned of root remains, washed, sectioned and dried; fresh Shi Hu is washed and sectioned as its fresh specification. Do not equate fresh and dried weights.')
entry('玉竹','玉竹','cut','净选洗净|润透|切厚片或段|干燥','Clean and wash|Moisten|Cut thick slices or sections|Dry','玉竹根茎净选、洗润后切厚片或段并干燥，制成方便称量和煎出的饮片。','Clean and moisten the rhizomes, cut thick slices or sections and dry to make a dispensing and decoction form.')
entry('黄精','黄精','cut','净选药材|洗润|切厚片|干燥','Clean medicinal material|Wash and moisten|Cut thick slices|Dry','从黄精药材制片可净选、洗润、切厚片、干燥。制黄精、酒黄精有另定辅料和蒸煮工序；原案未标制法，不能写成已做九蒸九晒。','Making slices from Huang Jing medicinal material uses cleaning, washing, moistening, thick slicing and drying. Further prepared or wine-processed forms have dedicated aids and steaming or boiling routes; nine-cycle processing is not inferred.',notice('核对实际给付的黄精品规；这里不替原案选定制黄精或酒黄精。','Confirm the dispensed form instead of selecting a prepared or wine-processed form for the case.'))
entry('天花粉','天花粉','cut','净选洗净|润透|切厚片|干燥','Clean and wash|Moisten|Cut thick slices|Dry','天花粉药用的是栝楼等植物的根，并不是花粉末。根药材净选、洗润后切厚片、干燥。','Tian Hua Fen is a medicinal root, not flower pollen. Clean and moisten the root material, cut thick slices and dry.')
entry('枸杞子','枸杞子','clean','净选果实|去果梗杂质','Clean fruit|Remove stalks and impurities','重点挑净杂质和果梗，保留符合标准的干燥成熟果实；不默认再加盐、酒或蜜炒。','Clean the dried mature fruits and remove stalks and impurities. Salt, wine or honey processing is not automatically added.')
entry('香附','香附','cut','净选|润透|切薄片或捣碎|干燥筛屑','Clean|Moisten|Slice thinly or break|Dry and sieve','香附净选、润透后可制薄片或碎粒，再干燥筛屑。醋香附、酒香附、盐香附等有不同辅料，原案普通名下不自动附加。','Clean and moisten Xiang Fu, make thin slices or broken pieces, dry and sieve. Vinegar, wine and salt forms require distinct additional aids.')
entry('升麻','升麻','cut','净选略泡|洗净润透|切厚片|干燥','Clean and briefly soak|Wash and moisten|Cut thick slices|Dry','升麻药材先净选、略泡，洗净润透后切厚片、干燥。蜜炙升麻另需炼蜜加工。','Clean and briefly soak Sheng Ma, wash and moisten, cut thick slices and dry. Honey-processed Sheng Ma is a further specification.')
entry('地肤子','地肤子','clean','净选|筛去灰屑','Clean|Sieve dust','细小果实以净选、筛去灰屑为主，不能把所有果实都一律清洗、切片或炒制。','The small fruits mainly require cleaning and sieving. Washing, slicing or roasting is not a universal requirement for all fruit materials.')
entry('白鲜皮','白鲜皮','cut','净选洗净|稍润|切片|干燥','Clean and wash|Moisten lightly|Slice|Dry','药用根皮净选、洗净，稍润至适于切制后切片并干燥，保留其药用根皮部分。','Clean and wash the medicinal root bark, lightly soften for cutting, slice and dry, retaining the medicinal bark portion.')
entry('苦参','苦参','cut','去残留根头|分档洗润|切厚片|干燥','Remove root-head remains|Sort, wash and moisten|Cut thick slices|Dry','苦参去残留根头、分开大小，洗润至适合切制，切厚片、干燥。不把苦参当成名称带“参”的补益药去蜜炙。','Remove root-head remains, sort by size, wash and soften, cut thick slices and dry. Its name does not justify treating it as a honey-processed tonic root.')
entry('土茯苓','土茯苓','cut','净选|未切者浸润|切薄片|干燥','Clean|Soften uncut material|Cut thin slices|Dry','土茯苓是根茎类药材，与茯苓菌核不同。未切片的药材浸润后切薄片、干燥，不套用茯苓切块的工序。','Tu Fu Ling is a rhizome, unlike fungal Fu Ling. Soften uncut material, cut thin slices and dry instead of applying the Fu Ling block-making process.')
entry('酸枣仁','酸枣仁','clean','净选去核壳|临用捣碎','Remove shell remains|Crush before use','净选种仁、去残留核壳等杂质，用时捣碎。炒酸枣仁还需另行炒制，不能把原案普通名直接改成炒品。','Clean the kernels, remove remaining shell impurities and crush before use. Roasted Suan Zao Ren undergoes additional heating and is not inferred here.')
entry('干姜','干姜','cut','净选|略泡洗润|切厚片或块|干燥','Clean|Briefly soak, wash and moisten|Cut thick slices or blocks|Dry','从干姜药材出发，净选、略泡、洗润，制厚片或块后干燥。另经砂烫才成为炮姜，炒炭又是另一规格。','Starting with dried ginger medicinal material, clean, briefly soak, wash, moisten, cut thick slices or blocks and dry. Sand processing makes Pao Jiang; char processing produces another form.')
entry('炙甘草','甘草','honey','净甘草片|炼蜜拌润|文火炙制|放凉','Clean licorice slices|Moisten with prepared honey|Heat gently|Cool','净甘草片与规定炼蜜拌匀、闷润，再用文火加热翻动至规定深黄色、蜜液被吸收且不粘手，取出放凉。不是将甘草放入成药汤后加蜂蜜。','Mix clean licorice slices with the prescribed prepared honey, allow it to penetrate, then heat gently while turning to the specified deep-yellow, absorbed and non-sticky endpoint; remove and cool. This is not honey added to the drink.')
entry('炒扁豆','白扁豆','fry','净白扁豆|文火炒制|微黄略具焦斑|放凉筛屑','Clean beans|Roast gently|Slightly yellow with light spots|Cool and sieve','按国家炒白扁豆规范，净白扁豆经文火炒至微黄色、略具焦斑，取出放凉、筛去灰屑，用时捣碎。此处是本方实际这味药的加工说明。','The national roasted white hyacinth bean process heats clean beans gently until slightly yellow with light scorched spots, then cools and sieves them; crush before use. This explains the ingredient actually named in this formula.')
entry('芡实','芡实','clean','净选|去硬壳|临用捣碎','Clean|Remove hard shell|Crush before use','除杂及硬壳，保留药用种仁，按要求临用捣碎；麸炒芡实是另加麦麸炒制后的规格。','Remove impurities and hard shell, retain the medicinal kernel and crush before use as specified. Bran-roasted Qian Shi is a further processed form.')
entry('薏苡仁','薏苡仁','clean','净选|除外壳|去杂质','Clean|Remove outer hull|Remove impurities','去净外壳和杂质，保留符合标准的种仁。炒薏苡仁、麸炒薏苡仁另有加热工序，不自动套用到普通名。','Remove outer hulls and impurities, retaining qualified kernels. Roasted and bran-roasted Yi Yi Ren have additional heating processes not inferred from this name.')
entry('防风','防风','cut','净选洗净|润透|切段或厚片|干燥','Clean and wash|Moisten|Section or slice thickly|Dry','防风根净选、洗净、润透后切段或厚片，再干燥，便于按原方称量。','Clean, wash and soften the roots, cut sections or thick slices and dry for weighing according to the prescription.')
entry('小茴香','小茴香','clean','净选|去杂质','Clean|Remove impurities','国家普通小茴香条以除去杂质为炮制步骤。盐小茴香另有盐水拌润、炒制过程，不能由普通小茴香名推定。','The national ordinary Xiao Hui Xiang process removes impurities. Salt-processing involves a separate salt-solution and heating route not inferred here.')
entry('蒲黄','蒲黄','clean','揉散结块|除花丝杂质|过筛','Loosen clumps|Remove filaments and impurities|Sieve','蒲黄为花粉类药材，揉散结块，除去花丝杂质、过筛；不用一套水洗切片法。包煎是入锅方式，另列在煎前处理。','Pu Huang is a pollen material: loosen clumps, remove filaments and impurities, and sieve rather than applying a wash-and-slice routine. Bag-decoction is a separate before-boiling instruction.')
entry('五灵脂','五灵脂','clean','拣净杂质|干燥','Pick out impurities|Dry','五灵脂先拣净杂质、干燥。醋五灵脂需另外醋制；本案只写五灵脂和包煎，不把包煎误作炮制。','Pick out impurities and dry Wu Ling Zhi. Vinegar processing is an additional route; the recorded bag-decoction instruction is not itself production processing.')
entry('乌药','乌药','cut','去老根杂质|分档浸润|切薄片|干燥','Remove old roots|Sort and soften|Cut thin slices|Dry','未切片的乌药去老根和杂质，分档浸润至可切制，制薄片后干燥；已经制片的无需再重复泡切。','For uncut Wu Yao, remove old roots and impurities, sort and soften, cut thin slices and dry. Already prepared slices do not need repeat soaking and cutting.')
entry('艾叶','艾叶','clean','去枝梗杂质|筛灰屑','Remove stalks and impurities|Sieve dust','净选叶片，去枝梗杂质、筛去灰屑。醋炙艾叶、醋艾炭和艾绒是不同加工方向，不能仅凭“艾叶”认定原案已选其中一种。','Clean the leaves, remove stalks and impurities and sieve dust. Vinegar-processed leaves, vinegar-charred leaves and moxa wool are distinct forms not selected by this unmarked name.')

// Separately administered and follow-up materials are labelled by phase in the UI.
entry('三七粉','三七','cut','净选三七|洗净干燥|粉碎成细粉','Clean San Qi|Wash and dry|Mill to fine powder','取合格净三七，洗净干燥后粉碎成细粉，并按直接口服饮片要求控制质量。原案此粉另冲服，不并入汤剂煎煮。','Clean, wash and dry qualified San Qi, mill to fine powder and apply the quality controls for directly administered medicinal material. This case administers the powder separately.')
entry('醋北柴胡','柴胡','vinegar','净柴胡片|拌醋闷润|炒干|放凉','Clean Chai Hu slices|Moisten with vinegar|Heat dry|Cool','先制成净柴胡片，再与规定醋液拌匀、闷润，使辅料吸收后加热炒干。复诊才用这一规格，初诊柴胡不因此变更。','Prepare clean Chai Hu slices, mix and moisten with the prescribed vinegar, then heat dry and cool. This form appears only at follow-up, without changing the initial prescription.')
entry('醋郁金','郁金','vinegar','净郁金片|拌醋闷润|炒至规定程度|放凉','Clean Yu Jin slices|Moisten with vinegar|Heat to its endpoint|Cool','净郁金片经规定醋液拌润后炒制，按该品规控制色泽与干湿程度。不是临煎时把醋倒进整剂药中。','Moisten clean Yu Jin slices with the prescribed vinegar and heat to the colour and moisture endpoint specified for that form. This is not vinegar poured into the full decoction.')
entry('盐知母','知母','salt','净知母片|盐水拌润|炒干|放凉','Clean Zhi Mu slices|Moisten with salt solution|Heat dry|Cool','知母先净选洗润切片，再以规定盐水拌润、加热炒至要求程度。盐量按生产标准控制，不凭口味加盐。','Prepare cleaned Zhi Mu slices, moisten with the prescribed salt solution and heat to the specified endpoint. The aid is controlled by the production standard, not by taste.')
entry('醋香附','香附','vinegar','净香附|醋液拌润|按品规炙或蒸|干燥','Clean Xiang Fu|Moisten with vinegar|Heat or steam as specified|Dry','醋香附可有醋炙、醋蒸等规范路线：净香附先与规定醋液拌润，再按对应工艺加工。复诊名未进一步写明路线，按实际标签核对。','Vinegar Xiang Fu has specified heating or steaming routes: moisten cleaned material with vinegar and apply the appropriate process. The follow-up name alone does not select the precise route.')
entry('山药','山药','cut','净选洗润|切厚片|干燥','Clean and moisten|Cut thick slices|Dry','山药药材净选、洗润后切厚片、干燥；淮山是其常用名称。普通山药片与炒山药不混为一项。','Clean and moisten Shan Yao medicinal material, cut thick slices and dry. Huai Shan is a common name; ordinary and roasted slices remain distinct.')
entry('炒淮山','山药','fry','净山药片|核对炒法|按规范炒制|放凉','Clean Shan Yao slices|Confirm roasting route|Roast under its standard|Cool','淮山即山药，炒淮山表示炒制后的山药片；本案在三诊加入。是否麸炒或其他炒法，原文未进一步说明，不能代填。','Huai Shan is Shan Yao; the roasted form is added at the third visit. The source does not identify bran or another roasting route, so none is selected for it.',notice('三诊新增，不属于初诊配药清单；具体炒法按药袋核对。','Added only at the third visit, outside the initial set; confirm the actual roasting specification.'))
entry('龙眼肉','龙眼肉','clean','净选果肉|除壳核杂质','Clean fruit flesh|Remove shell and stone remains','净选龙眼果肉，去净残壳、果核及杂质；没有酒蒸字样时，不额外写成酒制龙眼肉。','Clean the fruit flesh and remove remaining shell, stones and impurities. Wine steaming is not inferred from the unmarked name.')
entry('吴茱萸','吴茱萸','clean','净选|去粗梗杂质','Clean|Remove coarse stalks and impurities','普通吴茱萸去粗梗及杂质。制吴茱萸另有甘草液闷润、加热等过程，需核对实际品规，不能直接用普通名代替确认。','Ordinary Wu Zhu Yu is cleaned of coarse stalks and impurities. Zhi Wu Zhu Yu has additional licorice-solution and heating steps; confirm the actual form.')
entry('丹参','丹参','cut','去杂残茎|洗润|切厚片|干燥','Remove stem remains|Wash and moisten|Cut thick slices|Dry','丹参去杂质和残茎，洗润后切厚片、干燥。酒丹参需另行酒制，不把复诊普通丹参名改作酒品。','Remove impurities and residual stems, wash and moisten, cut thick slices and dry. Wine Dan Shen needs further processing and is not inferred from the follow-up record.')

profiles['荞麦花粉'] = { name:'荞麦花粉',method:'clean',summary:t('基原、品规待核对','Confirm identity and specification'),stages:[t('核对基原','Confirm identity'),t('核对执行标准','Check its standard'),t('核对加工条文','Check the processing entry')],detail:t('本次没有取得与该案给付规格一致的原始炮制条文，不能把“花粉”擅自解释成洗、炒、蒸或磨粉。先核对药袋的基原、执行标准及工艺，确认后再补入具体工序。','No original processing entry matching the supplied form in this case has been verified. Washing, roasting, steaming or milling must not be inferred from the name. Confirm the botanical identity, label standard and process first.'),notice:t('这是待核实项，不以其他花粉或荞麦粉的工艺替代。','This remains unverified; another pollen or buckwheat flour process is not substituted.'),needsConfirmation:true,verified:false,sources:[{title:t('中国中医药报 · 荞麦花粉来源辨别','China TCM News · buckwheat pollen identities'),url:'https://www.cntcm.com.cn/content/202504/30/c273940.html'}] }

export const FOLLOWUP_PROCESSING = {
 'insomnia-20180308': [{visit:1,names:['醋北柴胡','炒白术','醋郁金','盐知母','砂仁','川芎','醋香附']}],
 'dryness-20160927': [{visit:1,names:['山茱萸','龙眼肉']}],
 'eczema-20111110': [{visit:0,names:['苍术','炒扁豆']},{visit:1,names:['茯苓','薏苡仁']},{visit:2,names:['山药']}],
 'diarrhea-202205': [{visit:1,names:['砂仁','炒淮山']}],
 'dysmenorrhea-20230715': [{visit:0,names:['吴茱萸','丹参']}]
}
export function materialProcessing(name) { return Object.prototype.hasOwnProperty.call(profiles,name) ? profiles[name] : null }
export function followupProcessing(reading) {
 return (FOLLOWUP_PROCESSING[reading.id] || []).map(group => ({ ...group, label: reading.followups[group.visit].label, materials: group.names.map(materialProcessing) }))
}
export function processingReferenceText(profile, locale = 'zh-CN') {
 if (!profile) return ''
 return [...profile.sources, ...PROCESSING_TIMING_REFERENCES].map(source => (locale === 'en-US' ? source.title.en : source.title.zh) + (source.document ? '\n' + source.document : '') + '\n' + source.url).join('\n\n')
}

// A monograph's endpoint is not an implied number of minutes. Production
// parameters require a matched form, material grade, equipment and validation.
export const PROCESSING_TIMING_REFERENCES = [
 { title:t('时长与终点 · 重庆炮制通则（工序参考）','Timing and endpoints · Chongqing processing principles'),url:CQ+'#page=412',document:'附录1：软化、干燥、炮炙' },
 { title:t('工艺条件 · 福建药监局炮制规范申报要求','Process conditions · Fujian drug administration requirements'),url:'https://yjj.scjgj.fujian.gov.cn/zwgk/gstg/tzgg/202603/t20260303_7104239.htm',document:'附件2：炮制工艺研究资料' },
 { title:t('软化与干燥终点 · 中华中医药学会2025公示稿（技术参考）','Softening and drying endpoints · CACM 2025 consultation draft, technical reference'),url:'https://www.cacm.org.cn/2025/02/06/31261/',document:'切制技术要求-公示稿，第4、6节；不是现行强制标准' }
]
const variableTime = t('本条未规定固定分钟或小时', 'No fixed minutes or hours stated')
const noWaiting = t('按操作完成，不设固定等待时间','Finish the operation; no prescribed waiting time')

function stageTiming(profile, stage, index) {
 const name=stage.zh, toxic=['半夏','法夏'].includes(profile.name)
 let kind='clean', time=noWaiting
 let endpoint=t('除净该步列出的杂质或非药用部分，达到相应净度要求。','Remove the listed impurities or non-medicinal parts to the required cleanliness.')
 let conditions=t('受杂质多少、原料状态和设备效率影响，不靠多放置一段时间代替净选。','Impurity load, material condition and equipment affect the work; waiting does not replace cleaning.')
 if (profile.verified === false) {
  kind='unverified';time=t('对应品规未核实，时长待核对','Form unverified; timing unresolved')
  endpoint=t('先取得对应基原、执行标准和加工条文，不用其他花粉或面粉的时长替代。','Confirm the identity, applicable standard and process before assigning a duration; do not borrow another pollen or flour process.')
  conditions=t('原料和工艺未确认，无法推算。','The material and process are not confirmed.')
 } else if (/核对|检验|分南北/.test(name)) {
  kind='confirm';time=t('按品规核对或检验完成，不以等待计时','Complete specification checks or testing, rather than waiting')
  endpoint=t('品规、执行标准和该项检查已明确；“检验合格”不能换算为固定小时。','Confirm the form, standard and required checks; passing a test is not a fixed-hour process.')
  conditions=t('取决于对应项目和生产检验流程。','This depends on the checks and production testing process.')
 } else if (toxic) {
  kind='professional';time=t('依对应专业工艺，不给家庭计时值','Use the dedicated professional process, not a home timer')
  endpoint=t('按对应半夏品规控制辅料处理、干燥和质量检验；不能只凭泡够几天或尝麻验收。','Apply the specified Ban Xia process and its quality tests; elapsed days or tasting for numbness do not establish safety.')
  conditions=t('法半夏、清半夏、姜半夏的处理不同，不能共用时间表。','Fa, Qing and Jiang Ban Xia do not share one processing timetable.')
 } else if (/发芽/.test(name)) {
  kind='germinate';time=variableTime
  endpoint=t('达到对应谷芽或麦芽标准要求的发芽程度，再按其工艺干燥。','Reach the germination endpoint for the particular grain material, then dry under its process.')
  conditions=t('种子批次、温湿度和发芽条件不同；不能把两种芽药套成同一日数。','Seed batch, temperature, moisture and species affect duration; the two materials do not share one fixed day count.')
 } else if (/放凉/.test(name)) {
  kind='cool';time=variableTime
  endpoint=t('按生产工艺充分散热后进入下一步；不把“放凉”规定成统一几分钟。','Allow sufficient cooling for the next production step; cooling is not one universal minute count.')
  conditions=t('批量、铺层厚度、散热方式和环境温度会改变冷却速度。','Batch size, layer depth, cooling method and ambient temperature affect cooling rate.')
 } else if (/干燥|晾干/.test(name)) {
  kind='dry';time=variableTime
  endpoint=t('及时按该品种规定方式干燥，以适用水分等质量项目检验为准；不能只看表面干了。','Dry promptly by the specified method and meet the applicable moisture and quality checks; surface dryness alone is insufficient.')
  conditions=t('片厚、铺层、初始含水量、设备、风量和温湿度都会改变所需时长。','Slice and layer thickness, initial moisture, equipment, airflow, temperature and humidity affect duration.')
  if (/低温/.test(name)) endpoint=t('低温及时干燥，按适用水分项目检验完成；“低温”本身不等于某个固定小时数。','Dry promptly at the specified low temperature and meet the applicable moisture test; low temperature does not imply a fixed number of hours.')
  if (profile.name==='生姜') endpoint=t('本条为鲜姜规格，不新增干燥等待工序。','This is fresh ginger; no drying wait is added.')
 } else if (/炙或蒸|核对炒法/.test(name)) {
  kind='confirm';time=t('先核对具体工艺，不能合并推算时长','Confirm the particular process before assigning a duration')
  endpoint=t('先明确清炒、辅料炒或蒸制等实际品规，再采用该工艺的终点和参数。','Identify the actual dry-roasted, aided-roasted or steamed form, then use that process’s endpoint and parameters.')
  conditions=t('不同工艺、辅料和设备的时间不能互换。','Times from different methods, aids and equipment are not interchangeable.')
 } else if (/炒|炙制|热砂|烫制|鼓起|棕褐|微黄/.test(name)) {
  kind='heat';time=variableTime
  endpoint=t('炒炙到本味上文规定的颜色、吸液和质地等终点，达到后取出，不以多炒几分钟替代。','Use this material’s colour, liquid-absorption and texture endpoints described above, then remove it; extra minutes do not replace endpoint control.')
  conditions=t('火力、设备、投料量、原料含水量和辅料用量会影响时间。','Heat input, equipment, batch size, starting moisture and aid quantity affect duration.')
  if(profile.name==='炮姜')endpoint=t('烫至干姜鼓起、表面棕褐色，再筛砂放凉；不是炒成外黑内褐的姜炭。','Heat until the dried ginger puffs and its surface is brown, then sieve and cool; this is not the black-surfaced charcoal form.')
  if(profile.name==='炒扁豆')endpoint=t('文火炒至微黄色、略具焦斑，取出放凉；本条没有规定统一炒几分钟。','Roast gently until slightly yellow with light scorched spots, then remove and cool; the entry gives no universal minute count.')
  if(profile.name==='炙甘草')endpoint=t('按本品要求炙至深黄色、蜜液被吸收且不粘手，再取出放凉。','Heat to the specified deep-yellow, absorbed-honey and non-sticky endpoint, then remove and cool.')
 } else if (/蒸|煮/.test(name)) {
  kind='steam';time=variableTime
  endpoint=t('按本条要求蒸透、煮透或软化到适于切制；不是沿用汤剂头煎的分钟数。','Steam or boil through, or soften for cutting as specified; this is not the first-boil timetable of a decoction.')
  conditions=t('原料块大小、含水量、蒸煮设备与批量影响时间。','Material size, moisture, equipment and batch size affect duration.')
 } else if (/润|浸|略泡/.test(name)) {
  kind='moisten';time=variableTime
  endpoint=t('润到内外湿润一致、软硬适合切制；由专业人员试切等检查，不是只等表面变湿。','Moisten evenly through to a suitable cutting texture; trained staff use checks such as a trial cut rather than surface wetness alone.')
  conditions=t('药材粗细、质地、初始干湿、加水量和季节温度不同，所需时间不同。','Material size, texture, starting moisture, water quantity and seasonal temperature affect duration.')
  if(profile.name==='木香')endpoint=t('检查时内外都已润软，能完整切成规定厚片；只湿表面、中心仍干硬，不算闷透。','Check that the root has softened through and can be cut into the required intact thick slices; a wet surface with a dry hard centre is not moistened through.')
  if (/拌润/.test(name)) endpoint=t('规定辅料拌匀并吸收入药材，达到该品规要求后进入炒炙；不另套统一闷几小时。','Distribute and absorb the specified aid to the required endpoint before heating; no universal moistening-hour count is added.')
 } else if (/洗/.test(name)) {
  kind='wash';time=noWaiting
  endpoint=t('按该步洗去附着泥沙等不洁物，及时取出、沥水；不把洗净等同于长时间浸泡。','Wash off adhering dirt as specified, then remove and drain promptly; washing is not prolonged soaking.')
  conditions=t('原料洁净程度和给付形态不同；药房已加工饮片不照此重复漂洗。','Cleanliness and supplied form affect the work; already processed dispensing slices do not need this manufacturing wash repeated.')
 } else if (/切|轧扁/.test(name)) {
  kind='cut';time=noWaiting
  endpoint=t('达到本条片、段、丝或块的规定形状和尺寸，切后及时干燥；鲜用规格除外。','Reach the specified cut shape and dimensions, then dry promptly unless the form is used fresh.')
  conditions=t('原料软化程度、规格和设备影响操作时间，不靠延长等待使片型合格。','Softening, cut specification and equipment affect cutting time; waiting does not correct an unsuitable cut.')
  if(profile.name==='生姜')endpoint=t('洗净鲜姜，按原方片数切厚片或按标识捣破后使用，不新增干燥。','Wash the fresh ginger, cut the recorded slices or crush as labelled, and use without adding a drying step.')
 } else if (/捣|砸|粉碎|破开|揉散/.test(name)) {
  kind='crush';time=t('按“临用”要求处理，不设固定等待时间','Prepare shortly before use; no prescribed waiting time')
  endpoint=t('达到该品种要求的破碎程度；捣碎、去壳和粉碎成细粉不是一回事。','Reach the specified degree of breaking; crushing, shell removal and fine milling are distinct operations.')
  conditions=t('以实际给付规格为准，已经处理的饮片不重复研碎。','Follow the supplied form; do not re-mill already prepared material.')
  if(profile.name==='红枣')endpoint=t('按原方保留枚数，临用破开或依品规去核；不是把枣磨成细粉。','Keep the recorded fruit count, split shortly before use or remove stones as specified; do not mill the fruit to fine powder.')
  if(profile.name==='蒲黄')endpoint=t('揉散花粉结块，按本条筛除花丝杂质；不是额外水洗或磨成另一种粉剂。','Loosen the pollen clumps and sieve off filaments and impurities; this is not an additional wash or conversion to a different powder form.')
 }
 return {index,kind,stage,time,endpoint,conditions,fixedMinutes:null}
}

export function processingTiming(profile) {
 if(!profile)return {rows:[],preview:[]}
 const rows=profile.stages.map((stage,index)=>stageTiming(profile,stage,index))
 const primary=rows.filter(row=>['moisten','dry','heat','steam','germinate','professional','unverified'].includes(row.kind))
 // Show the first relevant waiting/heating step and the final drying/heating
 // step. Every stage and all influencing conditions remain available on demand.
 const candidates=primary.length?primary.filter((row,index)=>primary.findIndex(item=>item.kind===row.kind)===index):rows.slice(-1)
 const preview=candidates.length>2?[candidates[0],candidates[candidates.length-1]]:candidates
 return {rows,preview}
}

const methodTiming = {
 clean:t('以净度为终点，不设统一等待时间。','Finish to the required cleanliness, not a fixed waiting time.'),
 wash:t('洗以去净附着物为止；润以软硬适宜、内外湿润一致为准，时长随原料和环境变化。','Finish washing when clean; moistening depends on a suitable, even texture, with duration varying by material and conditions.'),
 cut:t('以该品种的片型、厚薄等规格为准；切后及时进入干燥或鲜用步骤。','Use the material-specific cut dimensions; then dry promptly or follow the fresh-use form.'),
 fry:t('按本味规定的颜色、气味、质地等终点；锅具、火力、批量不同，不能统一炒几分钟。','Use the material-specific colour, aroma and texture endpoints; equipment, heat and batch size prevent one universal roasting duration.'),
 zhi:t('按辅料吸收和该品种炮制终点控制；不同炙法不能共用分钟数。','Control aid absorption and the specified endpoint; different liquid-aid processes do not share one minute count.'),
 steam:t('依品种和工艺蒸透或达到规定程度；原料大小和设备会改变时长。','Steam through or reach the specified endpoint; material size and equipment change the duration.'),
 boil:t('依对应生产工艺煮透或达到规定程度，不使用汤剂头煎、二煎时间替代。','Boil to the production endpoint; do not substitute the first- or second-boil times of a decoction.'),
 calcine:t('按该矿物或贝壳品规及经验证工艺判定，不设所有煅品通用的时长。','Apply the particular mineral or shell specification and validated process, not a universal calcining time.'),
 vinegar:t('醋炙、醋蒸、醋煮的时长不同；先明确品规，再按吸收、炒干或蒸透等终点控制。','Identify vinegar heating, steaming or boiling first, then use its absorption, drying or penetration endpoint.'),
 honey:t('拌润至辅料按工艺吸收，再炙至本品规定程度；不以统一闷几小时、炒几分钟替代。','Moisten for aid absorption, then heat to the specified endpoint; no universal moistening hours or roasting minutes are added.'),
 wine:t('酒炙、酒蒸、酒炖须分别按工艺计时和判定终点，不能互借时间。','Wine heating, steaming and stewing need their own validated time and endpoint controls.'),
 salt:t('按该品种盐水拌润、吸收及后续加热工艺控制，不统一设定闷润或炒制时长。','Use the material-specific salt-solution absorption and heating process, not one fixed moistening or heating duration.'),
 ginger:t('姜汁拌润、姜液蒸煮等方法不同，按实际品规控制；半夏须专业减毒及检验。','Ginger moistening and boiling routes differ; use the actual specification. Ban Xia needs professional toxicity reduction and testing.'),
 oil:t('依油脂、药材和对应工艺终点控制，不使用普通食物油炒的计时。','Use the specified fat, material and process endpoint rather than food-frying times.')
}
for(const method of PROCESSING_METHODS)method.timing=methodTiming[method.id]
