export interface ProvincePortal {
  province: string;
  regionCodes: string[];
  portalName: string;
  portalUrl: string;
}

/** All 31 provincial-level administrative regions of mainland China with official exam portals. */
export const PROVINCE_PORTALS: ProvincePortal[] = [
  { province: '北京', regionCodes: ['CN-BJ'], portalName: '北京市人事考试服务频道', portalUrl: 'https://rsj.beijing.gov.cn/ywsite/bjpta/' },
  { province: '天津', regionCodes: ['CN-TJ'], portalName: '天津市人力资源和社会保障局', portalUrl: 'https://hrss.tj.gov.cn/' },
  { province: '河北', regionCodes: ['CN-HE'], portalName: '河北省人事考试网', portalUrl: 'https://www.hebpta.com.cn/' },
  { province: '山西', regionCodes: ['CN-SX'], portalName: '山西人事考试专栏', portalUrl: 'https://rst.shanxi.gov.cn/rsks/' },
  { province: '内蒙古', regionCodes: ['CN-NM'], portalName: '内蒙古人事考试信息网', portalUrl: 'http://www.impta.com.cn/' },
  { province: '辽宁', regionCodes: ['CN-LN'], portalName: '辽宁省人事考试网', portalUrl: 'https://rst.ln.gov.cn/' },
  { province: '吉林', regionCodes: ['CN-JL'], portalName: '吉林省公务员考试网', portalUrl: 'http://www.jlgwyks.cn/' },
  { province: '黑龙江', regionCodes: ['CN-HL'], portalName: '黑龙江省人事考试网', portalUrl: 'https://www.hljrsks.org.cn/' },
  { province: '上海', regionCodes: ['CN-SH'], portalName: '上海市职业能力考试院', portalUrl: 'https://rsj.sh.gov.cn/xxzsp/ksy/' },
  { province: '江苏', regionCodes: ['CN-JS'], portalName: '江苏省人事考试网', portalUrl: 'https://jshrss.jiangsu.gov.cn/' },
  { province: '浙江', regionCodes: ['CN-ZJ'], portalName: '浙江省公务员考试录用网', portalUrl: 'https://gwy.zjks.gov.cn/' },
  { province: '安徽', regionCodes: ['CN-AH'], portalName: '安徽省人事考试网', portalUrl: 'http://www.apta.gov.cn/' },
  { province: '福建', regionCodes: ['CN-FJ'], portalName: '福建省人事考试网', portalUrl: 'https://www.fjpta.com/' },
  { province: '江西', regionCodes: ['CN-JX'], portalName: '江西人事考试网', portalUrl: 'https://www.jxpta.com/' },
  { province: '山东', regionCodes: ['CN-SD'], portalName: '山东人事考试信息网', portalUrl: 'http://hrss.shandong.gov.cn/rsks/' },
  { province: '河南', regionCodes: ['CN-HA'], portalName: '河南人事考试网', portalUrl: 'http://www.hnrsks.com/' },
  { province: '湖北', regionCodes: ['CN-HB'], portalName: '湖北省人事考试网', portalUrl: 'https://www.hbsrsksy.cn/' },
  { province: '湖南', regionCodes: ['CN-HN'], portalName: '湖南人事考试网', portalUrl: 'http://www.hunanpea.com/' },
  { province: '广东', regionCodes: ['CN-GD', 'CN-GD-SZ'], portalName: '广东省人事考试局', portalUrl: 'https://rsks.gd.gov.cn/' },
  { province: '广西', regionCodes: ['CN-GX'], portalName: '广西人事考试网', portalUrl: 'http://www.gxpta.com.cn/' },
  { province: '海南', regionCodes: ['CN-HI'], portalName: '海南省考试局', portalUrl: 'https://ea.hainan.gov.cn/' },
  { province: '重庆', regionCodes: ['CN-CQ'], portalName: '重庆市人力资源和社会保障局', portalUrl: 'https://rlsbj.cq.gov.cn/' },
  { province: '四川', regionCodes: ['CN-SC'], portalName: '四川人事考试网', portalUrl: 'https://www.scpta.com.cn/' },
  { province: '贵州', regionCodes: ['CN-GZ'], portalName: '贵州人事考试信息网', portalUrl: 'https://www.gzrsks.com.cn/' },
  { province: '云南', regionCodes: ['CN-YN'], portalName: '云南人事考试网', portalUrl: 'https://hrss.yn.gov.cn/ynrsksw/' },
  { province: '西藏', regionCodes: ['CN-XZ'], portalName: '西藏自治区人力资源和社会保障厅', portalUrl: 'https://hrss.xizang.gov.cn/' },
  { province: '陕西', regionCodes: ['CN-SN'], portalName: '陕西人事考试网', portalUrl: 'http://www.sxrsks.cn/' },
  { province: '甘肃', regionCodes: ['CN-GS'], portalName: '甘肃组工网', portalUrl: 'http://www.gszg.gov.cn/' },
  { province: '青海', regionCodes: ['CN-QH'], portalName: '青海省人事考试信息网', portalUrl: 'http://www.qhpta.com/' },
  { province: '宁夏', regionCodes: ['CN-NX'], portalName: '宁夏人事考试中心', portalUrl: 'http://www.nxpta.com/' },
  { province: '新疆', regionCodes: ['CN-XJ'], portalName: '新疆人事考试中心', portalUrl: 'https://www.xjrsks.com.cn/' },
];

export const PROVINCE_ORDER = PROVINCE_PORTALS.map((p) => p.province);

export function extractProvinceName(regionLabel: string | undefined, regionCode: string): string {
  const label = regionLabel ?? '';
  for (const p of PROVINCE_PORTALS) {
    if (label.startsWith(p.province)) return p.province;
  }
  for (const p of PROVINCE_PORTALS) {
    if (p.regionCodes.some((code) => regionCode === code || regionCode.startsWith(code + '-'))) {
      return p.province;
    }
  }
  return label || regionCode;
}

export function getProvinceOrderIndex(province: string): number {
  const idx = PROVINCE_ORDER.indexOf(province);
  return idx === -1 ? 999 : idx;
}
