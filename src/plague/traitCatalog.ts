import type {
  CountryPolicyDef,
  CountryPolicyId,
  HumanAiPersona,
  PathogenPresetId,
  PathogenTraitDef,
  VirusAiPersona,
} from './types'

export interface PathogenPresetDef {
  id: PathogenPresetId
  label: string
  tagline: string
  defaultName: string
  baseStats: {
    dna: number
    infectivity: number
    severity: number
    lethality: number
    cureResistance: number
    coldResist: number
    heatResist: number
    drugResist: number
    mutationRate: number
  }
}

export const PATHOGEN_PRESETS: PathogenPresetDef[] = [
  {
    id: 'bacteria',
    label: '细菌 (Bacteria)',
    tagline: '均衡稳健，环境适应性强，经典瘟疫路线',
    defaultName: 'PAX-19 苍白杆菌',
    baseStats: {
      dna: 22,
      infectivity: 14,
      severity: 2,
      lethality: 0,
      cureResistance: 6,
      coldResist: 0.4,
      heatResist: 0.4,
      drugResist: 0.3,
      mutationRate: 0.08,
    },
  },
  {
    id: 'virus',
    label: '病毒 (Virus)',
    tagline: '极高自然变异率与传播速度，容易过早暴露引起警觉',
    defaultName: 'V-77 绯红流感',
    baseStats: {
      dna: 20,
      infectivity: 17,
      severity: 4,
      lethality: 0.5,
      cureResistance: 4,
      coldResist: 0.2,
      heatResist: 0.2,
      drugResist: 0.1,
      mutationRate: 0.24,
    },
  },
  {
    id: 'fungus',
    label: '真菌 (Fungus)',
    tagline: '跨国扩散慢但抗药性与隐蔽潜伏极强，后期极难根除',
    defaultName: 'Myc-0 灰烬孢子',
    baseStats: {
      dna: 26,
      infectivity: 10,
      severity: 1,
      lethality: 0,
      cureResistance: 14,
      coldResist: 0.6,
      heatResist: 0.5,
      drugResist: 0.6,
      mutationRate: 0.05,
    },
  },
  {
    id: 'bioweapon',
    label: '生化兵器 (Bio-Weapon)',
    tagline: '自带致死基因链，与解药研发展开极速生死竞速',
    defaultName: 'Project-OMEGA',
    baseStats: {
      dna: 24,
      infectivity: 15,
      severity: 10,
      lethality: 6,
      cureResistance: 10,
      coldResist: 0.5,
      heatResist: 0.5,
      drugResist: 0.5,
      mutationRate: 0.12,
    },
  },
  {
    id: 'cognitive_meme',
    label: '认知模因 (Info-Meme)',
    tagline: '借现代交通与社交网络极速渗透，瓦解国家稳定度与治理协作',
    defaultName: 'MEME-∞ 失序回声',
    baseStats: {
      dna: 24,
      infectivity: 18,
      severity: 5,
      lethality: 0,
      cureResistance: 12,
      coldResist: 0.8,
      heatResist: 0.8,
      drugResist: 0.2,
      mutationRate: 0.16,
    },
  },
]

export const VIRUS_PERSONAS: Array<{ id: VirusAiPersona; label: string; desc: string }> = [
  { id: 'stealth', label: '潜伏憋大招（经典猥琐流）', desc: '前期刻意压低严重性与致死率、退化高调症状，铺满全球后再一波点满致命爆发' },
  { id: 'blitz', label: '闪电突袭（高速高压流）', desc: '不惜暴露也要抢点传播与致死，直接打崩各国医疗和秩序、拖垮解药研发' },
  { id: 'adaptive', label: '见招拆招（适应反制流）', desc: '紧盯人类封航、封境与解药进度，精准补抗寒/抗药/基因重组与替代表达通道' },
]

export const HUMAN_PERSONAS: Array<{ id: HumanAiPersona; label: string; desc: string }> = [
  { id: 'coalition', label: '全球联防（WHO 铁腕派）', desc: '尽早预警、果断停航封境并协调大国集中资助解药研发' },
  { id: 'economy_first', label: '经济优先（迟疑绥靖派）', desc: '初期顾忌经济和民意、尽量避免封城与停航，直到死亡暴涨才被迫转向' },
  { id: 'fragmented', label: '大国博弈（各自为战派）', desc: '各国按自身 CAP 与 DRI 体制行事，可能瞒报、甩锅、各自囤药或强硬军管' },
]

export const PATHOGEN_TRAITS: PathogenTraitDef[] = [
  // === 传播途径 (Transmission) ===
  {
    id: 'air_1',
    name: '气溶胶微粒 I',
    branch: 'transmission',
    cost: 9,
    prereqs: [],
    description: '借密闭空间与民航客舱循环传播，提升航空跨国跳板概率。',
    effects: { infectivity: 7, airBonus: 0.45 },
  },
  {
    id: 'air_2',
    name: '高效过滤穿透 II',
    branch: 'transmission',
    cost: 15,
    prereqs: ['air_1'],
    description: '穿透客机高效滤网与干燥气候屏障，大幅强化国际航线扩散。',
    effects: { infectivity: 11, airBonus: 0.75, heatResist: 0.4 },
  },
  {
    id: 'water_1',
    name: '水源与海运 I',
    branch: 'transmission',
    cost: 9,
    prereqs: [],
    description: '经由饮水系统与货轮压舱水扩散，提升海港与岛国渗透率。',
    effects: { infectivity: 7, seaBonus: 0.5 },
  },
  {
    id: 'water_2',
    name: '远洋耐盐生物膜 II',
    branch: 'transmission',
    cost: 15,
    prereqs: ['water_1'],
    description: '在远洋航线长期存活，绕开常规机场封锁渗透沿海与岛屿国家。',
    effects: { infectivity: 10, seaBonus: 0.85, coldResist: 0.3 },
  },
  {
    id: 'livestock_1',
    name: '陆路牲畜与贸易链',
    branch: 'transmission',
    cost: 8,
    prereqs: [],
    description: '依托跨境公路、铁路与农贸供应链，快速向陆地邻国蔓延。',
    effects: { infectivity: 8, landBonus: 0.6, mutationBonus: 0.03 },
  },
  {
    id: 'bird_1',
    name: '候鸟迁徙载体',
    branch: 'transmission',
    cost: 13,
    prereqs: ['livestock_1'],
    description: '无视人类关闭机场和陆路边境，靠迁徙鸟群实现远距跳岛传播。',
    effects: { infectivity: 9, landBonus: 0.45, airBonus: 0.55, mutationBonus: 0.05 },
  },
  {
    id: 'rodent_1',
    name: '城市啮齿类宿主',
    branch: 'transmission',
    cost: 11,
    prereqs: ['livestock_1'],
    description: '在高密度城市下水道与仓储区扎根，抵消轻中度居家封锁效果。',
    effects: { infectivity: 10, landBonus: 0.4 },
  },
  {
    id: 'blood_1',
    name: '体液与医疗暴露',
    branch: 'transmission',
    cost: 10,
    prereqs: [],
    description: '在医疗超负荷地区引发院内爆发，大幅提高发展中与贫困地区传播。',
    effects: { infectivity: 8, severity: 3, mutationBonus: 0.04 },
  },
  {
    id: 'extreme_bioaerosol',
    name: '超距气溶胶融合',
    branch: 'transmission',
    cost: 22,
    prereqs: ['air_2', 'water_2'],
    description: '水空双栖终极形态，即便严密封锁仍能借气流与物流持续外溢。',
    effects: { infectivity: 16, airBonus: 0.85, seaBonus: 0.85 },
  },

  // === 临床症状 (Symptom) ===
  {
    id: 'cough',
    name: '轻度咳嗽',
    branch: 'symptom',
    cost: 4,
    prereqs: [],
    description: '飞沫扩散增强传染性，但症状轻微不易引起高度戒备。',
    effects: { infectivity: 5, severity: 2 },
  },
  {
    id: 'sneezing',
    name: '高频喷嚏',
    branch: 'symptom',
    cost: 6,
    prereqs: ['cough'],
    description: '在人群聚集场所释放大量病原飞沫，显著拉升传播效率。',
    effects: { infectivity: 8, severity: 4 },
  },
  {
    id: 'pneumonia',
    name: '间质性肺炎',
    branch: 'symptom',
    cost: 9,
    prereqs: ['cough'],
    description: '寒冷地区尤为危险，开始消耗医疗床位并产生少量重症。',
    effects: { infectivity: 4, severity: 8, lethality: 3, coldResist: 0.4 },
  },
  {
    id: 'rash',
    name: '皮疹与低热',
    branch: 'symptom',
    cost: 5,
    prereqs: [],
    description: '接触传播略增，同时开始引发地方卫生机构关注。',
    effects: { infectivity: 5, severity: 3 },
  },
  {
    id: 'insomnia',
    name: '神经失眠与焦躁',
    branch: 'symptom',
    cost: 7,
    prereqs: ['rash'],
    description: '降低科研人员效率并推高社会恐慌，轻微拖慢全球解药推进。',
    effects: { severity: 6, cureResistance: 7 },
  },
  {
    id: 'paranoia',
    name: '群体猜忌与妄想',
    branch: 'symptom',
    cost: 11,
    prereqs: ['insomnia'],
    description: '动摇民众对政府封控和疫苗的信任，打击国家稳定度与解药协作。',
    effects: { severity: 10, cureResistance: 12 },
  },
  {
    id: 'fever',
    name: '高热休克',
    branch: 'symptom',
    cost: 10,
    prereqs: ['sneezing'],
    description: '剧烈高热显著推高医疗负担并开始造成成规模死亡。',
    effects: { infectivity: 3, severity: 10, lethality: 7 },
  },
  {
    id: 'pulmonary_edema',
    name: '肺水肿',
    branch: 'symptom',
    cost: 14,
    prereqs: ['pneumonia'],
    description: '致命性呼吸衰竭，同时剧烈咳沫维持一定传染力。',
    effects: { infectivity: 5, severity: 14, lethality: 14 },
  },
  {
    id: 'hemorrhagic_shock',
    name: '出血性休克',
    branch: 'symptom',
    cost: 19,
    prereqs: ['fever'],
    description: '多脏器急性出血，大幅推升致死率并震慑医疗体系。',
    effects: { severity: 18, lethality: 22 },
  },
  {
    id: 'total_organ_failure',
    name: '多器官衰竭',
    branch: 'symptom',
    cost: 28,
    prereqs: ['pulmonary_edema', 'hemorrhagic_shock'],
    description: '终极收割症状：极速收割感染者生命，但可能过快烧尽宿主。',
    effects: { severity: 26, lethality: 36 },
  },
  {
    id: 'necrosis',
    name: '组织坏死',
    branch: 'symptom',
    cost: 24,
    prereqs: ['hemorrhagic_shock'],
    description: '即便宿主死亡后遗体仍具强烈传染性，延缓传播链熄灭。',
    effects: { infectivity: 11, severity: 20, lethality: 20 },
  },

  // === 特殊抗性 (Ability) ===
  {
    id: 'cold_1',
    name: '耐寒外壳 I',
    branch: 'ability',
    cost: 8,
    prereqs: [],
    description: '适应高纬度寒冷地区（北欧、俄、加），突破低温衰减。',
    effects: { coldResist: 1.0 },
  },
  {
    id: 'cold_2',
    name: '极地抗冻包膜 II',
    branch: 'ability',
    cost: 14,
    prereqs: ['cold_1'],
    description: '在冰原和严冬环境下保持高活性，攻克格陵兰/西伯利亚防线。',
    effects: { coldResist: 1.5, infectivity: 3 },
  },
  {
    id: 'heat_1',
    name: '耐热稳定酶 I',
    branch: 'ability',
    cost: 8,
    prereqs: [],
    description: '适应热带与沙漠高温气候，加速赤道及中东/非洲扩散。',
    effects: { heatResist: 1.0 },
  },
  {
    id: 'heat_2',
    name: '高温热休克蛋白 II',
    branch: 'ability',
    cost: 14,
    prereqs: ['heat_1'],
    description: '在极端酷热与干旱环境中依旧高效传播。',
    effects: { heatResist: 1.5, infectivity: 3 },
  },
  {
    id: 'drug_1',
    name: '抗药性 I',
    branch: 'ability',
    cost: 11,
    prereqs: [],
    description: '突破发达国家（高 CAP.services）的常规抗生素与医疗压制。',
    effects: { drugResist: 1.1, cureResistance: 6 },
  },
  {
    id: 'drug_2',
    name: '广谱耐药突变 II',
    branch: 'ability',
    cost: 19,
    prereqs: ['drug_1'],
    description: '高度抵御现代医疗干预，在富裕国家也能迅猛传播并拖慢解药。',
    effects: { drugResist: 1.6, cureResistance: 14, infectivity: 4 },
  },
  {
    id: 'genetic_hardening',
    name: '基因硬化',
    branch: 'ability',
    cost: 15,
    prereqs: ['drug_1'],
    description: '大幅增加实验室测序和靶点解析难度，显著压低全球解药研发速度。',
    effects: { cureResistance: 22 },
  },
  {
    id: 'genetic_reshuffle',
    name: '基因重组（退回解药）',
    branch: 'ability',
    cost: 23,
    prereqs: ['genetic_hardening'],
    description: '重新洗牌表面抗原！立即迫使全球解药进度倒退 14% 并增强抗解药能力。',
    effects: { cureResistance: 16 },
  },
]

export const TRAIT_MAP: Record<string, PathogenTraitDef> = Object.fromEntries(
  PATHOGEN_TRAITS.map(t => [t.id, t]),
)

export const COUNTRY_POLICIES: Record<CountryPolicyId, CountryPolicyDef> = {
  close_airports: {
    id: 'close_airports',
    name: '停飞国际航班',
    shortLabel: '停航',
    description: '切断航空跨国输入与输出通道，对经济和民意有轻微冲击。',
    stabilityDelta: -3,
    cureBoost: 0,
    transmissionReduction: 0.12,
  },
  close_borders: {
    id: 'close_borders',
    name: '封锁陆海边境',
    shortLabel: '封境',
    description: '关闭陆路口岸与主要海港客运，大幅削弱邻国渗透。',
    stabilityDelta: -4,
    cureBoost: 0,
    transmissionReduction: 0.16,
  },
  lockdown_up: {
    id: 'lockdown_up',
    name: '升级社会封控',
    shortLabel: '升级封控',
    description: '提高封控等级（最高 3 级），高 CAP 国家效果极佳，高 DRI 国家更易掉稳定度。',
    stabilityDelta: -7,
    cureBoost: 0,
    transmissionReduction: 0.32,
  },
  fund_cure: {
    id: 'fund_cure',
    name: '重金资助解药研发',
    shortLabel: '资助解药',
    description: '将财政与科研能力倾斜至疫苗/特效药攻关，显著加速全球解药进度。',
    stabilityDelta: 1,
    cureBoost: 0.55,
    transmissionReduction: 0,
  },
  medical_surge: {
    id: 'medical_surge',
    name: '医疗总动员与方舱扩容',
    shortLabel: '医疗扩容',
    description: '紧急扩充重症监护资源，降低本国致死率并稳住社会恐慌。',
    stabilityDelta: 4,
    cureBoost: 0.15,
    transmissionReduction: 0.08,
  },
  public_hygiene: {
    id: 'public_hygiene',
    name: '全民口罩与卫生宣导',
    shortLabel: '卫生宣导',
    description: '低代价日常防护措施，平稳降低国内传染率且提振信心。',
    stabilityDelta: 2,
    cureBoost: 0.05,
    transmissionReduction: 0.15,
  },
  international_aid: {
    id: 'international_aid',
    name: '国际科研协作与援助',
    shortLabel: '国际协研',
    description: '开放基因测序共享并向重灾邻国援助医疗物资，拉升全球研发协同。',
    stabilityDelta: 2,
    cureBoost: 0.45,
    transmissionReduction: 0.06,
  },
  information_control: {
    id: 'information_control',
    name: '舆情管控 / 淡化疫情',
    shortLabel: '淡化保经济',
    description: '短期维稳保经济，但放松警戒会令暗中传播加快且延迟科研投入。',
    stabilityDelta: 5,
    cureBoost: -0.15,
    transmissionReduction: -0.12,
  },
  martial_law: {
    id: 'martial_law',
    name: '全国战时戒严',
    shortLabel: '战时戒严',
    description: '直接拉满封控并封锁全部口岸航线，压制崩溃边缘的疫情，但代价惨重。',
    stabilityDelta: -12,
    cureBoost: -0.1,
    transmissionReduction: 0.52,
  },
  lift_restrictions: {
    id: 'lift_restrictions',
    name: '解封复工复产',
    shortLabel: '解封复产',
    description: '下调一级封控并重开部分交通，恢复稳定度与财政，但存在二次反扑风险。',
    stabilityDelta: 8,
    cureBoost: 0.1,
    transmissionReduction: -0.22,
  },
}

export const POLICY_LIST: CountryPolicyDef[] = Object.values(COUNTRY_POLICIES)

export interface GodEventPreset {
  id: string
  label: string
  icon: string
  desc: string
}

export const GOD_EVENT_PRESETS: GodEventPreset[] = [
  { id: 'global_summit', label: '全球峰会大迁徙', icon: '✈', desc: '重开主要枢纽航班 1 轮并强行触发跨洲传播检定' },
  { id: 'lab_breakthrough', label: '科研奇迹突破', icon: '🧪', desc: '全球解药研发进度立即 +12%' },
  { id: 'super_mutation', label: '基因超级暴走', icon: '🧬', desc: '病毒获得 +24 DNA 并自动随机进化 1 个可用性状' },
  { id: 'political_split', label: '大国政治扯皮', icon: '⚡', desc: '前 5 大国稳定度 -12%，部分国家被迫放松一级封控' },
  { id: 'bio_drop', label: '空投神秘样本', icon: '☣', desc: '在 2 个尚未感染的大国直接制造零号感染源' },
  { id: 'global_lockdown', label: 'WHO 全球戒严令', icon: '🛡', desc: '全人类警觉拉满，前 6 大国全部启动封航与解药资助' },
]
