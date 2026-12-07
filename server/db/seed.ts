import { SUPERSTAR_TAG_NAME, type TeamConfiguration } from '../../shared/types.js';

export interface SeedTag {
  name: string;
  description: string;
  weight: number;
  enabled: number;
}

export interface SeedPlayer {
  canonicalName: string;
  englishName: string;
  aliases: string[];
  era: 'ACTIVE' | 'LEGEND';
  defaultPos: string;
  hintTags: string[];
  isSuperstar: number;
  categoryTags?: string[];
}

export const DEFAULT_SUPERSTAR_NAMES = [
  '贝利',
  '马拉多纳',
  '梅西',
  '克里斯蒂亚诺·罗纳尔多',
  '齐达内',
  '克鲁伊夫',
  '贝肯鲍尔',
  '雅辛',
] as const;

export const INITIAL_DRAW_TAGS: SeedTag[] = [
  { name: '皇马球员', description: '皇家马德里历史或现役效力的球员', weight: 10, enabled: 1 },
  { name: '巴萨球员', description: '巴塞罗那历史或现役效力的球员', weight: 10, enabled: 1 },
  { name: '意甲三强', description: '尤文图斯、AC米兰、国际米兰历史或现役球员', weight: 10, enabled: 1 },
  { name: '英超BIG6', description: '曼联、曼城、利物浦、阿森纳、切尔西、热刺球员', weight: 10, enabled: 1 },
  { name: '拜仁/多特球员', description: '拜仁慕尼黑或多特蒙德历史或现役球员', weight: 10, enabled: 1 },
  { name: '马竞球员', description: '马德里竞技历史或现役铁血战将', weight: 10, enabled: 1 },
  { name: '意甲劲旅', description: '罗马、那不勒斯、拉齐奥、亚特兰大等意甲劲旅历史或现役球员', weight: 10, enabled: 1 },
  { name: '法甲球员', description: '巴黎圣日耳曼、马赛、摩纳哥、里昂等法甲俱乐部历史或现役球员', weight: 10, enabled: 1 },
  { name: '荷甲球员', description: '阿贾克斯、埃因霍温、费耶诺德等荷甲俱乐部历史或现役球员', weight: 10, enabled: 1 },
  { name: '葡超球员', description: '本菲卡、波尔图、葡萄牙体育等葡超三强历史或现役球员', weight: 10, enabled: 1 },
  { name: '世界杯冠军', description: '曾随国家队夺得世界杯冠军的球员', weight: 10, enabled: 1 },
  { name: '欧洲杯冠军', description: '曾随国家队夺得欧洲杯冠军的球员', weight: 10, enabled: 1 },
  { name: '欧冠冠军成员', description: '曾夺得欧洲冠军联赛冠军的球员', weight: 10, enabled: 1 },
  { name: '金球奖得主/前三', description: '曾获金球奖或进入金球奖前三名的球星', weight: 8, enabled: 1 },
  { name: '南美桑巴/潘帕斯', description: '巴西、阿根廷、乌拉圭等南美国家队球星', weight: 10, enabled: 1 },
  { name: '法国/英格兰国脚', description: '法国或英格兰国家队历史与现役国脚', weight: 10, enabled: 1 },
  { name: '德国/荷兰战车', description: '德国或荷兰国家队历史与现役球星', weight: 10, enabled: 1 },
  { name: '意大利国家队', description: '意大利蓝衣军团历史与现役国脚', weight: 10, enabled: 1 },
  { name: '葡萄牙国家队', description: '葡萄牙五盾军团历史与现役国脚', weight: 10, enabled: 1 },
  { name: '西班牙国家队', description: '西班牙斗牛士军团历史与现役国脚', weight: 10, enabled: 1 },
  { name: '比利时/北欧', description: '比利时欧洲红魔及瑞典、丹麦、挪威、芬兰等北欧球星', weight: 10, enabled: 1 },
  { name: '东欧与巴尔干', description: '克罗地亚、捷克、波兰、塞尔维亚、乌克兰等东欧与巴尔干球星', weight: 10, enabled: 1 },
  { name: '非洲国家队', description: '喀麦隆、科特迪瓦、尼日利亚、塞内加尔、加纳、摩洛哥、埃及等非洲雄鹰球星', weight: 10, enabled: 1 },
  { name: '亚洲国家队', description: '中国、日本、韩国、伊朗、澳大利亚等亚足联历史与现役球星', weight: 10, enabled: 1 },
  { name: '传奇退役名宿', description: '已退役的历史传奇球星', weight: 10, enabled: 1 },
  { name: '现役当打球星', description: '当前仍在职业赛场效力的现役球星', weight: 10, enabled: 1 },
  { name: '中场指挥官', description: '司职前腰、中前卫或后腰的组织与拦截大师', weight: 10, enabled: 1 },
  { name: '带刀侍卫/边路飞翼', description: '司职中后卫、边后卫或翼卫的防守名将', weight: 10, enabled: 1 },
  { name: '门神降临', description: '历史与现役顶级门将', weight: 8, enabled: 1 },
  { name: '超级射手', description: '进球如麻的历史与现役顶级锋线杀手、金靴得主', weight: 10, enabled: 1 },
  { name: '铁肺', description: '体能充沛、覆盖全场的跑不死永动机与B2B悍将', weight: 10, enabled: 1 },
  { name: '精神领袖', description: '铁血队长、更衣室灵魂与逆境扛旗的精神图腾', weight: 10, enabled: 1 },
  { name: '盘带魔术师', description: '脚法华丽、擅长单兵突破与花式过人的技术流球星', weight: 10, enabled: 1 },
  { name: '重炮手/任意球大师', description: '拥有百步穿杨远射重炮或圆月弯刀任意球绝技的球星', weight: 10, enabled: 1 },
  { name: '喂饼大师', description: '视野开阔、精通手术刀直塞与精准传中的顶级组织核心与助攻王', weight: 10, enabled: 1 },
  { name: '铁血防线', description: '防守凶悍、正面拦截与防空能力极强的后防铁闸与扫荡后腰', weight: 10, enabled: 1 },
  { name: '追风快马', description: '爆发力惊人、反击犀利、生吃防线的速度型飞翼与锋线快马', weight: 10, enabled: 1 },
  { name: SUPERSTAR_TAG_NAME, description: '世界足坛殿堂级超级巨星（首抽5%起每位置递增2%，抽中一次后不再重复出现，唯一候选不可重随球员）', weight: 8, enabled: 1 },
];

export const INITIAL_PLAYERS_CATALOG: SeedPlayer[] = [
  {
    canonicalName: '罗纳尔多',
    englishName: 'Ronaldo Nazário',
    aliases: ['大罗', '外星人', '肥罗', 'R9', '罗纳尔多·纳扎里奥'],
    era: 'LEGEND',
    defaultPos: 'ST',
    hintTags: ['皇马球员', '巴萨球员', '意甲三强', '世界杯冠军', '金球奖得主/前三', '南美桑巴/潘帕斯', '传奇退役名宿'],
    isSuperstar: 0,
  },
  {
    canonicalName: '克里斯蒂亚诺·罗纳尔多',
    englishName: 'Cristiano Ronaldo',
    aliases: ['C罗', 'CR7', '小小罗', '总裁', '罗纳尔多'],
    era: 'ACTIVE',
    defaultPos: 'ST',
    hintTags: ['皇马球员', '英超BIG6', '意甲三强', '欧冠冠军成员', '金球奖得主/前三', '现役当打球星'],
    isSuperstar: 1,
  },
  {
    canonicalName: '罗纳尔迪尼奥',
    englishName: 'Ronaldinho',
    aliases: ['小罗', '足球精灵', 'R10', '罗纳尔多'],
    era: 'LEGEND',
    defaultPos: 'LW',
    hintTags: ['巴萨球员', '意甲三强', '世界杯冠军', '欧冠冠军成员', '金球奖得主/前三', '南美桑巴/潘帕斯', '传奇退役名宿'],
    isSuperstar: 0,
  },
  {
    canonicalName: '梅西',
    englishName: 'Lionel Messi',
    aliases: ['梅球王', '里奥·梅西', '小跳蚤', 'GOAT', 'Leo Messi'],
    era: 'ACTIVE',
    defaultPos: 'RW',
    hintTags: ['巴萨球员', '世界杯冠军', '欧冠冠军成员', '金球奖得主/前三', '南美桑巴/潘帕斯', '现役当打球星'],
    isSuperstar: 1,
  },
  {
    canonicalName: '贝利',
    englishName: 'Pelé',
    aliases: ['球王贝利', '黑珍珠'],
    era: 'LEGEND',
    defaultPos: 'CF',
    hintTags: ['世界杯冠军', '南美桑巴/潘帕斯', '传奇退役名宿'],
    isSuperstar: 1,
  },
  {
    canonicalName: '马拉多纳',
    englishName: 'Diego Maradona',
    aliases: ['老马', '迭戈·马拉多纳', '球王马拉多纳'],
    era: 'LEGEND',
    defaultPos: 'CAM',
    hintTags: ['巴萨球员', '世界杯冠军', '南美桑巴/潘帕斯', '传奇退役名宿'],
    isSuperstar: 1,
  },
  { canonicalName: '齐达内', englishName: 'Zinedine Zidane', aliases: ['齐祖', '齐玄宗'], era: 'LEGEND', defaultPos: 'CAM', hintTags: ['皇马球员', '意甲三强', '世界杯冠军', '欧冠冠军成员', '金球奖得主/前三', '法国/英格兰国脚', '传奇退役名宿', '中场指挥官'], isSuperstar: 1 },
  { canonicalName: '克鲁伊夫', englishName: 'Johan Cruyff', aliases: ['巴萨教父', '飞人克鲁伊夫'], era: 'LEGEND', defaultPos: 'CF', hintTags: ['巴萨球员', '欧冠冠军成员', '金球奖得主/前三', '德国/荷兰战车', '传奇退役名宿'], isSuperstar: 1 },
  { canonicalName: '贝肯鲍尔', englishName: 'Franz Beckenbauer', aliases: ['足球皇帝', '凯撒大帝'], era: 'LEGEND', defaultPos: 'CB', hintTags: ['拜仁/多特球员', '世界杯冠军', '欧冠冠军成员', '金球奖得主/前三', '德国/荷兰战车', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 1 },
  { canonicalName: '马尔蒂尼', englishName: 'Paolo Maldini', aliases: ['马队', '保罗·马尔蒂尼'], era: 'LEGEND', defaultPos: 'LB', hintTags: ['意甲三强', '欧冠冠军成员', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '姆巴佩', englishName: 'Kylian Mbappé', aliases: ['神龟', '基利安·姆巴佩', '姆总'], era: 'ACTIVE', defaultPos: 'LW', hintTags: ['皇马球员', '世界杯冠军', '法国/英格兰国脚', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '哈兰德', englishName: 'Erling Haaland', aliases: ['魔人布欧', '埃尔林·哈兰德'], era: 'ACTIVE', defaultPos: 'ST', hintTags: ['英超BIG6', '拜仁/多特球员', '欧冠冠军成员', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '范巴斯滕', englishName: 'Marco van Basten', aliases: ['天鹅王子', '巴斯滕'], era: 'LEGEND', defaultPos: 'ST', hintTags: ['意甲三强', '欧冠冠军成员', '金球奖得主/前三', '德国/荷兰战车', '传奇退役名宿'], isSuperstar: 0 },
  { canonicalName: '古利特', englishName: 'Ruud Gullit', aliases: ['辫帅'], era: 'LEGEND', defaultPos: 'CAM', hintTags: ['意甲三强', '英超BIG6', '欧冠冠军成员', '金球奖得主/前三', '德国/荷兰战车', '传奇退役名宿'], isSuperstar: 0 },
  { canonicalName: '里杰卡尔德', englishName: 'Frank Rijkaard', aliases: ['黑天鹅'], era: 'LEGEND', defaultPos: 'CDM', hintTags: ['意甲三强', '欧冠冠军成员', '德国/荷兰战车', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '亨利', englishName: 'Thierry Henry', aliases: ['大帝', '蒂埃里·亨利', '海布里国王'], era: 'LEGEND', defaultPos: 'LW', hintTags: ['巴萨球员', '英超BIG6', '意甲三强', '世界杯冠军', '欧冠冠军成员', '法国/英格兰国脚', '传奇退役名宿'], isSuperstar: 0 },
  { canonicalName: '哈维', englishName: 'Xavi Hernández', aliases: ['哈维·埃尔南德斯', '呼吸机'], era: 'LEGEND', defaultPos: 'RCM', hintTags: ['巴萨球员', '世界杯冠军', '欧冠冠军成员', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '伊涅斯塔', englishName: 'Andrés Iniesta', aliases: ['小白', '安德烈斯·伊涅斯塔'], era: 'LEGEND', defaultPos: 'LCM', hintTags: ['巴萨球员', '世界杯冠军', '欧冠冠军成员', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '布斯克茨', englishName: 'Sergio Busquets', aliases: ['布教授', '球盲过滤器'], era: 'ACTIVE', defaultPos: 'CDM', hintTags: ['巴萨球员', '世界杯冠军', '欧冠冠军成员', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '莫德里奇', englishName: 'Luka Modrić', aliases: ['魔笛', '卢卡·莫德里奇'], era: 'ACTIVE', defaultPos: 'RCM', hintTags: ['皇马球员', '英超BIG6', '欧冠冠军成员', '金球奖得主/前三', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '克罗斯', englishName: 'Toni Kroos', aliases: ['宽言宽语', '托尼·克罗斯', '阿宽'], era: 'LEGEND', defaultPos: 'LCM', hintTags: ['皇马球员', '拜仁/多特球员', '世界杯冠军', '欧冠冠军成员', '德国/荷兰战车', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '卡塞米罗', englishName: 'Casemiro', aliases: ['胖虎'], era: 'ACTIVE', defaultPos: 'CDM', hintTags: ['皇马球员', '英超BIG6', '欧冠冠军成员', '南美桑巴/潘帕斯', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '德布劳内', englishName: 'Kevin De Bruyne', aliases: ['丁丁', 'KDB'], era: 'ACTIVE', defaultPos: 'RCM', hintTags: ['英超BIG6', '欧冠冠军成员', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '罗德里', englishName: 'Rodri', aliases: ['罗德里·埃尔南德斯', '世一腰'], era: 'ACTIVE', defaultPos: 'CDM', hintTags: ['英超BIG6', '欧冠冠军成员', '金球奖得主/前三', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '贝林厄姆', englishName: 'Jude Bellingham', aliases: ['贝林', '祖德·贝林厄姆'], era: 'ACTIVE', defaultPos: 'CAM', hintTags: ['皇马球员', '拜仁/多特球员', '欧冠冠军成员', '法国/英格兰国脚', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '维尼修斯', englishName: 'Vinícius Júnior', aliases: ['小熊', '熊皇', '维尼修斯·儒尼奥尔'], era: 'ACTIVE', defaultPos: 'LW', hintTags: ['皇马球员', '欧冠冠军成员', '南美桑巴/潘帕斯', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '卡卡', englishName: 'Kaká', aliases: ['圣西罗王子', '里卡多·卡卡'], era: 'LEGEND', defaultPos: 'CAM', hintTags: ['皇马球员', '意甲三强', '世界杯冠军', '欧冠冠军成员', '金球奖得主/前三', '南美桑巴/潘帕斯', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '皮尔洛', englishName: 'Andrea Pirlo', aliases: ['睡皮', '安德烈亚·皮尔洛'], era: 'LEGEND', defaultPos: 'CDM', hintTags: ['意甲三强', '世界杯冠军', '欧冠冠军成员', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '内斯塔', englishName: 'Alessandro Nesta', aliases: ['亚历山德罗·内斯塔'], era: 'LEGEND', defaultPos: 'LCB', hintTags: ['意甲三强', '世界杯冠军', '欧冠冠军成员', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '卡纳瓦罗', englishName: 'Fabio Cannavaro', aliases: ['大卡纳瓦罗', '法比奥·卡纳瓦罗'], era: 'LEGEND', defaultPos: 'RCB', hintTags: ['皇马球员', '意甲三强', '世界杯冠军', '金球奖得主/前三', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '拉莫斯', englishName: 'Sergio Ramos', aliases: ['水爷', '塞尔吉奥·拉莫斯'], era: 'ACTIVE', defaultPos: 'RCB', hintTags: ['皇马球员', '世界杯冠军', '欧冠冠军成员', '现役当打球星', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '范戴克', englishName: 'Virgil van Dijk', aliases: ['VVD', '世一卫'], era: 'ACTIVE', defaultPos: 'LCB', hintTags: ['英超BIG6', '欧冠冠军成员', '德国/荷兰战车', '现役当打球星', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '卡福', englishName: 'Cafu', aliases: ['巴西队长卡福'], era: 'LEGEND', defaultPos: 'RB', hintTags: ['意甲三强', '世界杯冠军', '欧冠冠军成员', '南美桑巴/潘帕斯', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '罗伯托·卡洛斯', englishName: 'Roberto Carlos', aliases: ['卡洛斯', '重炮卡洛斯'], era: 'LEGEND', defaultPos: 'LB', hintTags: ['皇马球员', '意甲三强', '世界杯冠军', '欧冠冠军成员', '南美桑巴/潘帕斯', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '拉姆', englishName: 'Philipp Lahm', aliases: ['队短', '菲利普·拉姆'], era: 'LEGEND', defaultPos: 'RB', hintTags: ['拜仁/多特球员', '世界杯冠军', '欧冠冠军成员', '德国/荷兰战车', '传奇退役名宿', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '马塞洛', englishName: 'Marcelo', aliases: ['队宠'], era: 'ACTIVE', defaultPos: 'LB', hintTags: ['皇马球员', '欧冠冠军成员', '南美桑巴/潘帕斯', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '阿尔维斯', englishName: 'Dani Alves', aliases: ['丹尼·阿尔维斯', '二爷'], era: 'LEGEND', defaultPos: 'RB', hintTags: ['巴萨球员', '意甲三强', '欧冠冠军成员', '南美桑巴/潘帕斯', '带刀侍卫/边路飞翼'], isSuperstar: 0 },
  { canonicalName: '布冯', englishName: 'Gianluigi Buffon', aliases: ['小将布冯', '吉安路易吉·布冯'], era: 'LEGEND', defaultPos: 'GK', hintTags: ['意甲三强', '世界杯冠军', '传奇退役名宿', '门神降临'], isSuperstar: 0 },
  { canonicalName: '卡西利亚斯', englishName: 'Iker Casillas', aliases: ['圣卡西', '伊克尔·卡西利亚斯'], era: 'LEGEND', defaultPos: 'GK', hintTags: ['皇马球员', '世界杯冠军', '欧冠冠军成员', '传奇退役名宿', '门神降临'], isSuperstar: 0 },
  { canonicalName: '诺伊尔', englishName: 'Manuel Neuer', aliases: ['臀新', '小新', '曼努埃尔·诺伊尔'], era: 'ACTIVE', defaultPos: 'GK', hintTags: ['拜仁/多特球员', '世界杯冠军', '欧冠冠军成员', '德国/荷兰战车', '现役当打球星', '门神降临'], isSuperstar: 0 },
  { canonicalName: '库尔图瓦', englishName: 'Thibaut Courtois', aliases: ['裤袜', '蒂博·库尔图瓦'], era: 'ACTIVE', defaultPos: 'GK', hintTags: ['皇马球员', '英超BIG6', '欧冠冠军成员', '现役当打球星', '门神降临'], isSuperstar: 0 },
  { canonicalName: '雅辛', englishName: 'Lev Yashin', aliases: ['黑蜘蛛', '八爪鱼', '列夫·雅辛'], era: 'LEGEND', defaultPos: 'GK', hintTags: ['金球奖得主/前三', '传奇退役名宿', '门神降临'], isSuperstar: 1 },
  { canonicalName: '莱万多夫斯基', englishName: 'Robert Lewandowski', aliases: ['莱万', '世一锋'], era: 'ACTIVE', defaultPos: 'ST', hintTags: ['巴萨球员', '拜仁/多特球员', '欧冠冠军成员', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '苏亚雷斯', englishName: 'Luis Suárez', aliases: ['苏牙', '路易斯·苏亚雷斯'], era: 'ACTIVE', defaultPos: 'ST', hintTags: ['巴萨球员', '英超BIG6', '欧冠冠军成员', '南美桑巴/潘帕斯', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '内马尔', englishName: 'Neymar Jr.', aliases: ['内少', '马儿'], era: 'ACTIVE', defaultPos: 'LW', hintTags: ['巴萨球员', '欧冠冠军成员', '南美桑巴/潘帕斯', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '本泽马', englishName: 'Karim Benzema', aliases: ['笨马', '背锅侠', '霸王龙'], era: 'ACTIVE', defaultPos: 'ST', hintTags: ['皇马球员', '欧冠冠军成员', '金球奖得主/前三', '法国/英格兰国脚', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '萨拉赫', englishName: 'Mohamed Salah', aliases: ['法老', '埃及法老'], era: 'ACTIVE', defaultPos: 'RW', hintTags: ['英超BIG6', '欧冠冠军成员', '现役当打球星'], isSuperstar: 0 },
  { canonicalName: '比利亚', englishName: 'David Villa', aliases: ['葫芦娃', '大卫·比利亚'], era: 'LEGEND', defaultPos: 'LF', hintTags: ['巴萨球员', '世界杯冠军', '欧冠冠军成员', '传奇退役名宿'], isSuperstar: 0 },
  { canonicalName: '罗本', englishName: 'Arjen Robben', aliases: ['小飞侠', '罗老汉'], era: 'LEGEND', defaultPos: 'RW', hintTags: ['皇马球员', '拜仁/多特球员', '英超BIG6', '欧冠冠军成员', '德国/荷兰战车', '传奇退役名宿'], isSuperstar: 0 },
  { canonicalName: '里贝里', englishName: 'Franck Ribéry', aliases: ['刀疤侠', '安联国王'], era: 'LEGEND', defaultPos: 'LW', hintTags: ['拜仁/多特球员', '欧冠冠军成员', '法国/英格兰国脚', '传奇退役名宿'], isSuperstar: 0 },
  { canonicalName: '维埃拉', englishName: 'Patrick Vieira', aliases: ['帕特里克·维埃拉'], era: 'LEGEND', defaultPos: 'LDM', hintTags: ['英超BIG6', '意甲三强', '世界杯冠军', '法国/英格兰国脚', '传奇退役名宿', '中场指挥官'], isSuperstar: 0 },
  { canonicalName: '坎特', englishName: "N'Golo Kanté", aliases: ['过不去', '恩戈洛·坎特'], era: 'ACTIVE', defaultPos: 'RDM', hintTags: ['英超BIG6', '世界杯冠军', '欧冠冠军成员', '法国/英格兰国脚', '现役当打球星', '中场指挥官'], isSuperstar: 0 },
];

export function createEmptyTeamConfig(managerName: string): TeamConfiguration {
  return {
    managerName,
    attackTactic: 'HIGH_POSSESSION',
    defenseTactic: 'ZONAL_MARKING',
    players: [],
  };
}

const SUPER_SCORER_NAMES = new Set<string>([
  '梅西', '克里斯蒂亚诺·罗纳尔多', '贝利', '马拉多纳', '克鲁伊夫', '迪斯蒂法诺', '普斯卡什', '济科', '普拉蒂尼', '亨利',
  '姆巴佩', '内马尔', '罗本', '萨拉赫', '贝尔', '大卫·比利亚', '比利亚', '孙兴慜', '弗朗切斯科·托蒂', '托蒂',
  '皮耶罗', '罗伯特·巴乔', '里瓦尔多', '卡卡', '托马斯·穆勒', '格列兹曼', '萨迪奥·马内', '斯特林', '热苏斯', '萨卡',
  '拉斐尔·莱奥', '克瓦拉茨赫利亚', '武磊', '兰帕德', '迪巴拉', '阿莱克西斯·桑切斯', '佩德罗', '德佩', '罗伊斯', '维尼修斯',
  '罗德里戈', '拉明·亚马尔', '罗纳尔迪尼奥', '乔治·贝斯特', '雅伊济尼奥', '迈克尔·欧文', '舍甫琴科', '哈兰德', '哈里·凯恩',
  '莱万多夫斯基', '苏亚雷斯', '本泽马', '伊布拉希莫维奇', '巴蒂斯图塔', '罗马里奥', '盖德·穆勒', '范巴斯滕', '费尔南多·托雷斯',
  '阿圭罗', '范尼斯特鲁伊', '肯尼·达格利什', '阿兰·希勒', '博比·查尔顿', '尤西比奥', '特维斯', '卡瓦尼', '德罗巴',
  '鲁梅尼格', '凯文·基冈', '埃里克·坎通纳', '韦恩·鲁尼', '谢林汉姆', '博格坎普', '佐拉', '劳尔', '迪奥戈·若塔', '恩昆库',
  '默滕斯', '米贾托维奇', '库巴拉', '梅阿查', '博尼佩尔蒂', '西沃里', '托马森', '邓普西', '多诺万',
]);

const IRON_LUNG_NAMES = new Set<string>([
  '马特乌斯', '坎特', '朴智星', '内德维德', '卡福', '罗伯托·卡洛斯', '萨内蒂', '加图索', '迈克尔·埃辛', '比达尔',
  '巴尔韦德', '巴雷拉', '史蒂文·杰拉德', '兰帕德', '罗伊·基恩', '帕特里克·维埃拉', '埃德加·戴维斯', '西多夫',
  '施魏因斯泰格', '迈克尔·巴拉克', '基米希', '罗伯逊', '阿方索·戴维斯', '阿什拉夫', '凯尔·沃克', '丹尼·阿尔维斯', '阿尔维斯',
  '菲利普·拉姆', '拉姆', '麦孔', '韦恩·鲁尼', '特维斯', '格列兹曼', '卡瓦尼', '德克兰·赖斯', '莫伊塞斯·凯塞多',
  '卡马文加', '加维', '德保罗', '科克', '马图伊迪', '纳因戈兰', '孙继海', '郑智', '赞布罗塔', '帕特里斯·埃弗拉',
  '利扎拉祖', '阿什利·科尔', '特奥·埃尔南德斯', '邓弗里斯', '卡瓦哈尔', '费兰·门迪', '约迪·阿尔巴', '奥利奇', '曼朱基奇',
  '贝尔纳多·席尔瓦', '范博梅尔', '佩德里', '德罗西', '布罗佐维奇', '扎卡', '埃芬博格', '塔尔德利', '邓加', '佩蒂特',
  '保利尼奥', '费尔南迪尼奥', '法比尼奥', '拉比奥', '格雷茨卡', '麦卡利斯特', '索博斯洛伊', '德尚', '马斯切拉诺', '坎比亚索',
  '罗德里', '卡塞米罗', '佩佩', '费德里科·基耶萨', '瓦尔迪', '阿莱克西斯·桑切斯', '佩里西奇', '布鲁诺·费尔南德斯',
  '贝林厄姆', '努诺·门德斯', '弗林蓬', '金斯利·科曼', '弗兰基·德容', '埃托奥', '马科斯·略伦特', '科瓦契奇', '扎伊尔-埃梅里',
  '维蒂尼亚', '库库雷利亚', '阿诺德', '迪马尔科', '里斯·詹姆斯', '利希施泰纳', '斯尔纳', '扬库洛夫斯基', '孔德', '巴尔德',
  '内斯肯斯', '路易斯·恩里克', '科库', '安东尼奥·孔蒂', '佩罗塔', '蒂加纳', '卡伦布', '穆蒂尼奥', '毛罗·席尔瓦', '阿姆拉巴特',
  '弗林斯', '哈格里夫斯', '埃默森', '吉尔伯托·席尔瓦', '克劳德·马克莱莱', '西蒙尼', '瓜尔达多', '卡拉古尼斯', '扎戈拉基斯',
]);

const SPIRIT_LEADER_NAMES = new Set<string>([
  '贝肯鲍尔', '马尔蒂尼', '巴雷西', '普约尔', '拉莫斯', '约翰·特里', '托尼·亚当斯', '罗伊·基恩', '帕特里克·维埃拉', '维埃拉',
  '史蒂文·杰拉德', '奥利弗·卡恩', '布冯', '卡西利亚斯', '诺伊尔', '马拉多纳', '梅西', '克里斯蒂亚诺·罗纳尔多', '齐达内',
  '克鲁伊夫', '博比·摩尔', '德尚', '邓加', '卡福', '萨内蒂', '戈丁', '基耶利尼', '文森特·孔帕尼', '范戴克', '里奥·费迪南德',
  '内马尼亚·维迪奇', '亚普·斯塔姆', '索尔·坎贝尔', '杰米·卡拉格', '费尔南多·耶罗', '佩佩', '蒂亚戈·席尔瓦', '卢西奥',
  '瓦尔特·萨穆埃尔', '贝尔戈米', '西雷阿', '萨默尔', '德塞利', '布兰科', '帕萨雷拉', '阿亚拉', '范志毅', '郑智',
  '菲利普·拉姆', '拉姆', '马特乌斯', '埃芬博格', '迈克尔·巴拉克', '弗朗切斯科·托蒂', '皮耶罗', '德罗西', '加图索', '劳尔',
  '哈维', '伊涅斯塔', '莫德里奇', '德罗巴', '韦恩·鲁尼', '埃里克·坎通纳', '西蒙尼', '马斯切拉诺', '彼得·舒梅切尔', '迪诺·佐夫',
  '雅辛', '博比·查尔顿', '普斯卡什', '迪斯蒂法诺', '阿兰·希勒', '科克', '洛里', '彼得·切赫', '凯洛尔·纳瓦斯', '库尔图瓦',
  '斯托伊奇科夫', '格奥尔基·哈吉', '奇拉维特', '巴尔德拉马', '索林', '坎比亚索', '德里赫特', '扎卡', '阿斯皮利奎塔',
  '大卫·席尔瓦', '吉梅内斯', '库利巴利', '鲁本·迪亚斯', '马尔基尼奥斯', '范佩西', '范巴斯滕', '古利特', '罗纳德·科曼',
  '莱万多夫斯基', '哲科', '皮克', '布斯克茨', '菲戈', '鲁伊·科斯塔', '尤西比奥', '科斯塔库塔', '阿尔贝蒂尼', '佐拉',
  '维亚利', '法切蒂', '卡洛斯·阿尔贝托', '斯尔纳', '齐沃', '苏格拉底', '弗里茨·瓦尔特', '桑奇斯', '卡马乔', '皮里',
]);

const DRIBBLE_MAGICIAN_NAMES = new Set<string>([
  '罗纳尔迪尼奥', '内马尔', '梅西', '埃登·阿扎尔', '加林查', '贝利', '罗纳尔多', '齐达内', '里瓦尔多', '菲戈', '罗本',
  '里贝里', '瑞恩·吉格斯', '维尼修斯', '姆巴佩', '德尼尔森', '夸雷斯马', '马赫雷斯', '登贝莱', '穆西亚拉', '维尔茨',
  '伊斯科', '萨内', '迪马利亚', '贝尔', '博班', '萨维切维奇', '米歇尔·劳德鲁普', '布莱恩·劳德鲁普', '乔治·贝斯特',
  '保罗·加斯科因', '奥科查', '卡索拉', '大卫·席尔瓦', '贝尔纳多·席尔瓦', '帕托', '罗比尼奥', '雅伊济尼奥', '萨迪奥·马内',
  '斯特林', '菲尔米诺', '罗德里戈', '萨卡', '拉明·亚马尔', '克瓦拉茨赫利亚', '拉斐尔·莱奥', '迪巴拉', '卢卡斯·莫拉',
  '费德里科·基耶萨', '格拉利什', '菲尔·福登', '纳尼', '库蒂尼奥', '弗兰基·德容', '佩德里', '因西涅', '皮耶罗',
  '罗伯特·巴乔', '佐拉', '夸德拉多', '阿莱克西斯·桑切斯', '华金', '雷耶斯', '胡安·马塔', '尼科·威廉姆斯', '巴勃罗·艾马尔',
  '里克尔梅', '特维斯', '阿圭罗', '拉维奇', '德佩', '齐耶赫', '三笘薰', '久保建英', '中田英寿', '香川真司', '孙兴慜',
  '拉菲尼亚', '卡拉斯科', '奥尔莫', '金斯利·科曼', '克鲁伊夫', '马拉多纳', '克里斯蒂亚诺·罗纳尔多', '亨利', '伊涅斯塔',
  '卡卡', '莫德里奇', '蒂亚戈', '博格巴', '哈维·西蒙斯', '帕斯托雷', '胡安·贝莱隆', '古尔库夫', '帕耶', '奥特加',
  '阿贝迪·贝利', '斯托伊科维奇', '普罗辛内茨基', '阿尔达·图兰', '吉诺拉', '伦森布林克', '西芒', '科威尔', '麦克马纳曼',
  '多纳多尼', '布鲁诺·孔蒂', '利特巴尔斯基', '波博斯基', '阿尔沙文', '卡萨诺', '西沃里', '托斯唐', '马塞洛', '坎塞洛',
]);

const CANNON_FREEKICK_NAMES = new Set<string>([
  '罗伯托·卡洛斯', '儒尼尼奥', '大卫·贝克汉姆', '米哈伊洛维奇', '皮尔洛', '普拉蒂尼', '济科', '罗纳德·科曼', '里瓦尔多',
  '克里斯蒂亚诺·罗纳尔多', '梅西', '罗纳尔迪尼奥', '皮耶罗', '罗伯特·巴乔', '佐拉', '巴蒂斯图塔', '阿德里亚诺', '伊布拉希莫维奇',
  '史蒂文·杰拉德', '兰帕德', '保罗·斯科尔斯', '迈克尔·巴拉克', '马特乌斯', '内德维德', '博比·查尔顿', '普斯卡什',
  '尤西比奥', '里维利诺', '胡尔克', '西多夫', '哈维·阿隆索', '克罗斯', '德布劳内', '埃里克森', '恰尔汗奥卢', '皮亚尼奇',
  '斯内德', '范德法特', '罗本', '贝尔', '孙兴慜', '巴尔韦德', '索博斯洛伊', '布鲁诺·费尔南德斯', '哈梅斯·罗德里格斯',
  '库蒂尼奥', '迪巴拉', '帕耶', '中村俊辅', '本田圭佑', '格奥尔基·哈吉', '斯托伊奇科夫', '鲁梅尼格', '范巴斯滕', '古利特',
  '范佩西', '韦恩·鲁尼', '亨利', '德罗巴', '路易斯·苏亚雷斯', '苏亚雷斯', '迭戈·弗兰', '卡瓦尼', '大卫·比利亚', '比利亚',
  '弗朗切斯科·托蒂', '雷科巴', '贝隆', '里克尔梅', '马拉多纳', '贝利', '奇拉维特', '塞尼', '布雷默', '安德烈亚斯·布雷默',
  '阿诺德', '特里皮尔', '格里马尔多', '迪马尔科', '科拉罗夫', '里瑟', '巴斯勒', '代斯勒', '施奈德', '哈斯勒', '内策尔',
  '舒斯特尔', '门迭塔', '斯坦科维奇', '哈姆西克', '纳因戈兰', '博格巴', '亚亚·图雷', '迈克尔·埃辛', '杰罗姆·博阿滕',
  '大卫·路易斯', '大卫·阿拉巴', '费尔南多·耶罗', '拉莫斯', '波多尔斯基', '哈塞尔巴因克', '西格诺里', '迪纳塔莱', '夸利亚雷拉',
]);

const ASSIST_MASTER_NAMES = new Set<string>([
  '梅西', '马拉多纳', '克鲁伊夫', '贝利', '齐达内', '普拉蒂尼', '哈维', '伊涅斯塔', '德布劳内', '莫德里奇', '克罗斯',
  '皮尔洛', '大卫·贝克汉姆', '厄齐尔', '法布雷加斯', '大卫·席尔瓦', '托马斯·穆勒', '丹尼·阿尔维斯', '阿尔维斯', '阿诺德',
  '瑞恩·吉格斯', '菲戈', '里贝里', '内马尔', '罗纳尔迪尼奥', '卡卡', '鲁伊·科斯塔', '里克尔梅', '巴勃罗·艾马尔', '贝隆',
  '古蒂', '哈维·阿隆索', '布斯克茨', '保罗·斯科尔斯', '史蒂文·杰拉德', '兰帕德', '博格坎普', '亨利', '本泽马', '苏亚雷斯',
  '韦恩·鲁尼', '弗朗切斯科·托蒂', '皮耶罗', '罗伯特·巴乔', '佐拉', '米歇尔·劳德鲁普', '布莱恩·劳德鲁普', '德科',
  '斯内德', '范德法特', '罗西基', '胡安·马塔', '卡索拉', '埃里克森', '布鲁诺·费尔南德斯', '贝尔纳多·席尔瓦', '厄德高',
  '维尔茨', '穆西亚拉', '佩德里', '弗兰基·德容', '蒂亚戈', '京多安', '拉基蒂奇', '哈梅斯·罗德里格斯', '库蒂尼奥', '迪马利亚',
  '萨拉赫', '孙兴慜', '格列兹曼', '哈里·凯恩', '菲尔米诺', '迪巴拉', '因西涅', '默滕斯', '塔迪奇', '科尔·帕尔默',
  '菲尔·福登', '格拉利什', '萨卡', '拉明·亚马尔', '维尼修斯', '姆巴佩', '罗本', '贝尔', '卡福', '罗伯托·卡洛斯', '马塞洛',
  '菲利普·拉姆', '拉姆', '约迪·阿尔巴', '罗伯逊', '坎塞洛', '基米希', '特里皮尔', '格里马尔多', '迪马尔科', '阿什拉夫',
  '麦孔', '巴尔德拉马', '苏格拉底', '济科', '里维拉', '内策尔', '奥弗拉特', '舒斯特尔', '哈吉', '格奥尔基·哈吉',
]);

const IRON_DEFENSE_NAMES = new Set<string>([
  '贝肯鲍尔', '马尔蒂尼', '巴雷西', '内斯塔', '卡纳瓦罗', '拉莫斯', '范戴克', '普约尔', '约翰·特里', '里奥·费迪南德',
  '内马尼亚·维迪奇', '亚普·斯塔姆', '索尔·坎贝尔', '托尼·亚当斯', '文森特·孔帕尼', '博比·摩尔', '费尔南多·耶罗', '佩佩',
  '瓦拉内', '皮克', '罗纳德·科曼', '戈丁', '科斯塔库塔', '蒂亚戈·席尔瓦', '卢西奥', '瓦尔特·萨穆埃尔', '贝尔戈米',
  '基耶利尼', '博努奇', '巴尔扎利', '西雷阿', '杰罗姆·博阿滕', '马茨·胡梅尔斯', '萨默尔', '德塞利', '布兰科', '帕萨雷拉',
  '阿亚拉', '范志毅', '米利唐', '吕迪格', '阿劳霍', '吉梅内斯', '鲁本·迪亚斯', '萨利巴', '加布里埃尔·马加良斯', '科纳特',
  '利桑德罗·马丁内斯', '德里赫特', '克里斯蒂安·罗梅罗', '巴斯托尼', '什克里尼亚尔', '格雷森·布雷默', '库利巴利', '马尔基尼奥斯',
  '詹蒂莱', '费拉拉', '阿尔代尔', '科勒', '特雷索尔', '里杰卡尔德', '罗德里', '罗伊·基恩', '帕特里克·维埃拉', '维埃拉',
  '吉尔伯托·席尔瓦', '克劳德·马克莱莱', '迈克尔·埃辛', '马斯切拉诺', '法比尼奥', '费尔南迪尼奥', '卡塞米罗', '布斯克茨',
  '西蒙尼', '加图索', '坎比亚索', '德罗西', '德尚', '佩蒂特', '邓加', '琼阿梅尼', '德克兰·赖斯', '莫伊塞斯·凯塞多',
  '坎特', '范博梅尔', '奈杰尔·德容', '毛罗·席尔瓦', '阿姆拉巴特', '马特乌斯', '埃德加·戴维斯', '比达尔', '萨内蒂',
  '利利安·图拉姆', '阿什利·科尔', '卡福', '菲利普·拉姆', '拉姆', '阿斯皮利奎塔', '卡瓦哈尔', '凯尔·沃克', '福格茨',
]);

const SPEED_DEMON_NAMES = new Set<string>([
  '姆巴佩', '罗纳尔多', '亨利', '贝尔', '克里斯蒂亚诺·罗纳尔多', '梅西', '罗本', '萨拉赫', '萨迪奥·马内', '维尼修斯',
  '阿方索·戴维斯', '凯尔·沃克', '阿什拉夫', '特奥·埃尔南德斯', '罗伯托·卡洛斯', '卡福', '迈克尔·欧文', '费尔南多·托雷斯',
  '奥巴梅扬', '瓦尔迪', '舍甫琴科', '帕托', '卡卡', '埃托奥', '德罗巴', '哈兰德', '拉斐尔·莱奥', '尼科·威廉姆斯',
  '马丁内利', '路易斯·迪亚斯', '拉什福德', '金斯利·科曼', '巴尔科拉', '斯特林', '萨内', '登贝莱', '拉菲尼亚',
  '费德里科·基耶萨', '普利西奇', '卢卡斯·莫拉', '胡尔克', '夸德拉多', '弗林蓬', '邓弗里斯', '努诺·门德斯', '巴尔德',
  '约迪·阿尔巴', '奥维马斯', '卡尼吉亚', '布洛欣', '孙兴慜', '三笘薰', '亨托', '克劳迪奥·洛佩斯', '伦森布林克', '洛萨诺',
  '加林查', '乔治·贝斯特', '雅伊济尼奥', '武磊', '罗德里戈', '拉明·亚马尔', '里贝里', '瑞恩·吉格斯', '罗伯特·皮雷',
  '佩里西奇', '卡拉斯科', '内马尔', '罗纳尔迪尼奥', '阿莱克西斯·桑切斯', '迪马利亚', '维尔纳', '伊萨克', '奥斯梅恩',
  '卢卡库', '马库斯·图拉姆', '阿内尔卡', '乔治·维阿', '车范根', '恩德里克', '西塞', '博克西奇', '保罗·富特雷', '达赫林',
]);

export function computeCategoryTagsForPlayer(
  hintTags: string[] = [],
  era = '',
  defaultPos = '',
  canonicalName = '',
  isSuperstar = false
): string[] {
  const result = new Set<string>(hintTags);

  for (const tag of hintTags) {
    if (
      [
        '曼联球员',
        '曼城球员',
        '利物浦球员',
        '阿森纳球员',
        '切尔西球员',
        '热刺球员',
        '英超冠军',
      ].includes(tag)
    ) {
      result.add('英超BIG6');
    }
    if (['尤文图斯', 'AC米兰', '国际米兰'].includes(tag)) {
      result.add('意甲三强');
    }
    if (['拜仁球员', '多特蒙德'].includes(tag)) {
      result.add('拜仁/多特球员');
    }
    if (tag === '欧冠冠军') {
      result.add('欧冠冠军成员');
    }
    if (['金球奖得主', '金球/世界足球先生'].includes(tag)) {
      result.add('金球奖得主/前三');
    }
    if (
      [
        '巴西国家队',
        '阿根廷国家队',
        '乌拉圭',
        '哥伦比亚',
        '智利',
        '巴拉圭',
        '厄瓜多尔',
        '桑托斯',
        '弗拉门戈',
      ].includes(tag)
    ) {
      result.add('南美桑巴/潘帕斯');
    }
    if (['法国国家队', '英格兰国家队'].includes(tag)) {
      result.add('法国/英格兰国脚');
    }
    if (['德国国家队', '荷兰国家队'].includes(tag)) {
      result.add('德国/荷兰战车');
    }
    if (tag === '意大利国家队') {
      result.add('意大利国家队');
    }
    if (tag === '葡萄牙国家队') {
      result.add('葡萄牙国家队');
    }
    if (tag === '西班牙国家队') {
      result.add('西班牙国家队');
    }
    if (
      [
        '喀麦隆',
        '摩洛哥',
        '加纳',
        '塞内加尔',
        '尼日利亚',
        '科特迪瓦',
        '埃及',
        '阿尔及利亚',
        '加蓬',
        '马里',
        '利比里亚',
        '多哥',
      ].includes(tag)
    ) {
      result.add('非洲国家队');
    }
    if (['日本', '韩国', '中国国家队', '澳大利亚', '伊朗', '沙特'].includes(tag)) {
      result.add('亚洲国家队');
    }
    if (['大巴黎球员', '马赛', '摩纳哥', '里昂', '里尔'].includes(tag)) {
      result.add('法甲球员');
    }
    if (['阿贾克斯', '埃因霍温', '费耶诺德'].includes(tag)) {
      result.add('荷甲球员');
    }
    if (['本菲卡', '波尔图', '葡萄牙体育'].includes(tag)) {
      result.add('葡超球员');
    }
    if (tag === '马竞球员') {
      result.add('马竞球员');
    }
    if (['罗马', '拉齐奥', '那不勒斯', '亚特兰大', '佛罗伦萨', '帕尔马'].includes(tag)) {
      result.add('意甲劲旅');
    }
    if (tag === '欧洲杯冠军') {
      result.add('欧洲杯冠军');
    }
    if (
      [
        '克罗地亚',
        '捷克',
        '波兰',
        '塞尔维亚',
        '乌克兰',
        '苏联传奇',
        '罗马尼亚',
        '保加利亚',
        '匈牙利',
        '斯洛文尼亚',
        '斯洛伐克',
      ].includes(tag)
    ) {
      result.add('东欧与巴尔干');
    }
    if (['比利时', '瑞典', '丹麦', '挪威', '芬兰'].includes(tag)) {
      result.add('比利时/北欧');
    }
  }

  if (era === 'LEGEND') {
    result.add('传奇退役名宿');
  } else if (era === 'ACTIVE') {
    result.add('现役当打球星');
  }

  const pos = (defaultPos || '').toUpperCase();
  if (['CAM', 'CM', 'CDM', 'LCM', 'RCM', 'LDM', 'RDM', 'LM', 'RM'].includes(pos)) {
    result.add('中场指挥官');
  } else if (['CB', 'LB', 'RB', 'LCB', 'RCB', 'LWB', 'RWB'].includes(pos)) {
    result.add('带刀侍卫/边路飞翼');
  } else if (pos === 'GK') {
    result.add('门神降临');
  }

  const name = (canonicalName || '').trim();
  if (isSuperstar || (DEFAULT_SUPERSTAR_NAMES as readonly string[]).includes(name)) {
    result.add(SUPERSTAR_TAG_NAME);
  }
  if (['梅阿查', '西沃里', '博尼佩尔蒂'].includes(name)) {
    result.add('意大利国家队');
  }
  if (name === '迪斯蒂法诺') {
    result.add('西班牙国家队');
    result.add('南美桑巴/潘帕斯');
  }
  if (['乔治·维阿', '阿德巴约'].includes(name)) {
    result.add('非洲国家队');
  }
  if (
    [
      '范佩西',
      '库伊特',
      '罗纳德·科曼',
      '罗纳尔多',
      '苏亚雷斯',
      '伊布拉希莫维奇',
      '罗本',
      '斯内德',
      '范尼斯特鲁伊',
      '范巴斯滕',
      '古利特',
      '里杰卡尔德',
      '博格坎普',
      '克鲁伊夫',
      '内斯肯斯',
      '伦森布林克',
      '亚普·斯塔姆',
      '西多夫',
      '埃德加·戴维斯',
      '弗兰基·德容',
      '德里赫特',
      '范德萨',
      '奥维马斯',
      '克鲁伊维特',
      '范德法特',
      '科库',
      '范博梅尔',
      '利特马宁',
      '埃里克森',
    ].includes(name)
  ) {
    result.add('荷甲球员');
  }
  if (
    [
      '哲科',
      '萨维切维奇',
      '哈姆西克',
      '布洛欣',
      '姆希塔良',
      '皮亚尼奇',
      '克瓦拉茨赫利亚',
      '米贾托维奇',
      '米哈伊洛维奇',
      '阿尔沙文',
      '斯托伊科维奇',
      '尤戈维奇',
      '凯日曼',
      '潘德夫',
    ].includes(name)
  ) {
    result.add('东欧与巴尔干');
  }
  if (name === '古德约翰森') {
    result.add('比利时/北欧');
  }
  if (pos === 'ST' || SUPER_SCORER_NAMES.has(name)) {
    result.add('超级射手');
  }
  if (IRON_LUNG_NAMES.has(name)) {
    result.add('铁肺');
  }
  if (SPIRIT_LEADER_NAMES.has(name)) {
    result.add('精神领袖');
  }
  if (DRIBBLE_MAGICIAN_NAMES.has(name)) {
    result.add('盘带魔术师');
  }
  if (CANNON_FREEKICK_NAMES.has(name)) {
    result.add('重炮手/任意球大师');
  }
  if (ASSIST_MASTER_NAMES.has(name)) {
    result.add('喂饼大师');
  }
  if (['CB', 'LCB', 'RCB'].includes(pos) || IRON_DEFENSE_NAMES.has(name)) {
    result.add('铁血防线');
  }
  if (SPEED_DEMON_NAMES.has(name)) {
    result.add('追风快马');
  }

  return Array.from(result);
}
