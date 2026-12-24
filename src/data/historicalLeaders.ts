import type { LeaderRecord } from './leaders'

// 修改：按底图当年管理实体和职务记录交接。中国 1966、1995 沿用已有档案。
const century = 'https://en.wikipedia.org/wiki/List_of_state_leaders_in_the_20th_century_(1951%E2%80%932000)'
const states = 'https://www.worldstatesmen.org/'
export const historicalLeaders = new Map<string, LeaderRecord>()
function add(admin: string, year: number, leader: string, sourceUrl = century) {
  const id = year + ':' + admin
  if (historicalLeaders.has(id)) throw new Error('领导人重复 ' + id)
  historicalLeaders.set(id, { id, leader, sourceUrl, retrievedAt: '2026-12-24',
    sourceName: sourceUrl === century ? 'Wikipedia 1951—2000 年国家领导人名录' : new URL(sourceUrl).hostname })
}
function terms(admin: string, role: string, entries: Record<number, string>, source = century) {
  for (const [year, names] of Object.entries(entries)) add(admin, Number(year), names + '（' + role + '）', source)
}

const china = "People's Republic of China"
terms(china, '中共中央主席', { 1960: '毛泽东', 1965: '毛泽东' })
add(china, 1978, '华国锋（中共中央主席、国务院总理），邓小平（年底成为实际最高领导人）')
add(china, 1992, '江泽民（中共中央总书记）')
add(china, 1994, '江泽民（中共中央总书记、国家主席）')
terms('United States of America', '总统', {
  1960: '艾森豪威尔', 1965: '林登·约翰逊', 1966: '林登·约翰逊', 1978: '吉米·卡特',
  1992: '乔治·赫伯特·沃克·布什', 1994: '比尔·克林顿', 1995: '比尔·克林顿',
})
terms('Japan', '首相', {
  1960: '岸信介、池田勇人', 1965: '佐藤荣作', 1966: '佐藤荣作', 1978: '福田赳夫、大平正芳',
  1992: '宫泽喜一', 1994: '细川护熙、羽田孜、村山富市', 1995: '村山富市',
}, 'https://en.wikipedia.org/wiki/List_of_prime_ministers_of_Japan')
terms('Federal Republic of Germany', '西德总理', { 1960: '阿登纳', 1965: '艾哈德', 1966: '艾哈德、基辛格', 1978: '施密特' })
terms('German Democratic Republic', '德国统一社会党中央第一书记', { 1960: '乌布利希', 1965: '乌布利希', 1966: '乌布利希' })
add('German Democratic Republic', 1978, '昂纳克（德国统一社会党中央总书记）')
terms('Federated Republic of Germany', '联邦总理', { 1992: '科尔', 1994: '科尔', 1995: '科尔' })
terms('British Empire', '英国首相', {
  1960: '麦克米伦', 1965: '哈罗德·威尔逊', 1966: '哈罗德·威尔逊', 1978: '卡拉汉',
  1992: '梅杰', 1994: '梅杰', 1995: '梅杰',
})
terms('French Fifth Republic', '总统', {
  1960: '戴高乐', 1965: '戴高乐', 1966: '戴高乐', 1978: '吉斯卡尔·德斯坦',
  1992: '密特朗', 1994: '密特朗', 1995: '密特朗、希拉克',
})
terms('Republic of India', '总理', {
  1960: '尼赫鲁', 1965: '夏斯特里', 1966: '夏斯特里、南达（代理）、英迪拉·甘地', 1978: '莫拉尔吉·德赛',
  1992: '纳拉辛哈·拉奥', 1994: '纳拉辛哈·拉奥', 1995: '纳拉辛哈·拉奥',
})
const ussr = 'Union of Soviet Socialist Republics'
terms(ussr, '苏共中央第一书记', { 1960: '赫鲁晓夫', 1965: '勃列日涅夫' })
add(ussr, 1966, '勃列日涅夫（苏共中央第一书记，年内改称总书记）')
add(ussr, 1978, '勃列日涅夫（苏共中央总书记）')
terms('Russian Federation', '总统', { 1992: '叶利钦', 1994: '叶利钦', 1995: '叶利钦' })
terms('Ukraine', '总统', { 1992: '克拉夫丘克', 1994: '克拉夫丘克、库奇马', 1995: '库奇马' })
add('Republic of Korea', 1960, '总统依次为李承晚、许政（代理）、郭尚勋（代理）、许政（代理）、白乐浚（代理）、尹潽善。总理依次为许政、张勉', states + 'Korea_South.htm')
terms('Republic of Korea', '总统', {
  1965: '朴正熙', 1966: '朴正熙', 1978: '朴正熙', 1992: '卢泰愚', 1994: '金泳三', 1995: '金泳三',
}, states + 'Korea_South.htm')
const brazil = states + 'Brazil.html'
terms('Brazilian Republic', '总统', { 1960: '库比契克', 1965: '卡斯特洛·布朗库', 1966: '卡斯特洛·布朗库' }, brazil)
add('Federated Republic of Brazil', 1978, '盖泽尔（总统）', brazil)
terms('Republic of Brazil', '总统', { 1992: '科洛尔、伊塔马尔·佛朗哥（先代理后正式就任）', 1994: '伊塔马尔·佛朗哥', 1995: '伊塔马尔·佛朗哥于元旦交接给卡多佐' }, brazil)
const southAfrica = states + 'South_Africa.html'
terms('South Africa', '总理', { 1960: '维沃尔德', 1965: '维沃尔德', 1966: '维沃尔德、东格斯（代理）、沃斯特', 1978: '沃斯特、彼得·博塔' }, southAfrica)
terms('South Africa', '总统', { 1992: '德克勒克', 1994: '德克勒克、曼德拉', 1995: '曼德拉' }, southAfrica)
