// Additional garden identities, checked against PolyU's primary herbal database.
const t = (zh, en) => ({ zh, en })
const source = t('香港理工大学：中草药资料库', 'Hong Kong Polytechnic University: herbal database')
const entry = (id, drawer, sprite, name, english, nature, natureEn, part, partEn, overview, overviewEn, caution, cautionEn, slug) => ({
 id, drawer, sprite: 39 + ['gouqi', 'fangfeng', 'renshen'].indexOf(id), gardenSprite: sprite,
 name: t(name, english), nature: t(nature, natureEn),
 distribution: { regions: t('本条先认识药用来源与部位。', 'Start with the medicinal source and part.'), context: t(part, partEn), source, url: 'https://herbaltcm.sn.polyu.edu.hk/tc/herbal/' + slug },
 question: t('先分清药用部位与传统用途。', 'Distinguish the medicinal part and traditional role.'),
 overview: t(overview, overviewEn), forms: [], caution: t(caution, cautionEn), source,
 url: 'https://herbaltcm.sn.polyu.edu.hk/tc/herbal/' + slug
})
export const GARDEN_CLINIC_HERBS = [
 entry('gouqi', 'blood', 4, '枸杞', 'Gou Qi', '甘，平 · 肝、肾', 'Sweet; neutral · liver, kidney',
  '学习的是枸杞的干燥成熟果实，不是叶或根皮。', 'The material is the dried ripe fruit, distinct from the leaf or root bark.',
  '传统用于滋补肝肾、益精明目。', 'Traditionally studied for liver/kidney nourishment and eye-related roles.',
  '与华法林存在相互作用的潜在风险，正在用药时应先核对。', 'A potential interaction with warfarin is reported; check existing medicines first.', 'barbary-wolfberry-fruit'),
 entry('fangfeng', 'wind', 9, '防风', 'Fang Feng', '辛、甘，温 · 肝、脾、膀胱', 'Pungent, sweet; warm · liver, spleen, bladder',
  '防风药材取植物防风的干燥根，不能按药名猜采收部位。', 'This material is the dried root of Saposhnikovia divaricata.',
  '传统用于解表祛风，兼有胜湿等用途。', 'Traditionally studied for exterior wind and dampness-related roles.',
  '阴虚火旺、血虚发痉者慎用，不能看到“风”字就选药。', 'Use requires caution in yin-deficiency heat or blood-deficiency spasm patterns.', 'divaricate-saposhnikovia-root'),
 entry('renshen', 'qi', 12, '人参', 'Ren Shen', '甘、微苦，平 · 心、脾、肺', 'Sweet, slightly bitter; neutral · heart, spleen, lung',
  '认识人参的根及根茎，与党参是不同的药材。', 'Study the root and rhizome of ginseng; it is distinct from Dang Shen.',
  '传统用于补气，兼补脾益肺、生津等用途。', 'Traditionally studied for qi, spleen/lung support and fluids.',
  '不宜与藜芦同用，避免过量；服用抗凝血药时须先核对。', 'Avoid combining with Li Lu or taking excessive amounts; check anticoagulant use.', 'ginseng')
]
export const GARDEN_HERB_CLUES = {
 gouqi: t('这种药材是干燥成熟果实，传统上滋补肝肾、益精明目。它是？', 'A dried ripe fruit traditionally studied for liver/kidney nourishment and eye-related roles. Which material?'),
 fangfeng: t('这种药材取干燥根，传统上解表祛风，兼有胜湿用途。它是？', 'A dried root traditionally studied for exterior wind and dampness-related roles. Which herb?'),
 renshen: t('这种补气药取根和根茎，与党参是不同药材。它是？', 'This qi-supporting root and rhizome is distinct from Dang Shen. Which herb?')
}
export const GARDEN_TRANSFER_CLUES = {
 gouqi: [t('师傅请你找成熟果实作标本，用来认识滋补肝肾这一方向。该找哪味？', 'Find the fruit specimen used to study liver/kidney nourishment. Which material?'), t('这种常见果实与华法林可能有相互作用，不能因常作食材便忽略用药。是哪味？', 'This familiar fruit has a potential warfarin interaction. Which material?')],
 fangfeng: [t('师傅要比较取根的温性解表药与取叶的薄荷，取根的是哪味？', 'Compare a warm exterior-wind root with mint leaf. Which is the root material?'), t('这种祛风药对阴虚火旺、血虚发痉者需谨慎，不可只按药名理解。是哪味？', 'This wind-related material needs caution in yin-deficiency heat and blood-deficiency spasm patterns. Which herb?')],
 renshen: [t('这味药用根及根茎，传统用途中既有补脾益肺，也有生津；与党参是不同药材。它是？', 'This root and rhizome is studied for spleen/lung support and fluids and is distinct from Dang Shen. Which material?'), t('这种补气药不宜与藜芦同用，也应避免过量，使用抗凝血药时尤其要核对。是哪味？', 'This qi-supporting material is not combined with Li Lu and needs anticoagulant review. Which herb?')]
}
