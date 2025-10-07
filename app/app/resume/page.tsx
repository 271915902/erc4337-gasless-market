export const metadata = {
  title: 'Resume · 余鑫',
  description: '一页简历，支持浏览器打印为 PDF',
};

export default function ResumePage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-8 print:px-0">
      <style>{`
        @page { size: A4; margin: 16mm; }
        @media print {
          .no-print { display: none !important; }
          html, body { background: #fff; }
        }
        h1 { font-size: 22px; font-weight: 700; margin: 0 0 8px; }
        h2 { font-size: 16px; font-weight: 700; margin: 16px 0 8px; }
        h3 { font-size: 14px; font-weight: 700; margin: 12px 0 6px; }
        p, li { font-size: 12px; line-height: 1.6; }
        ul { margin: 6px 0 6px 18px; }
        .divider { height: 1px; background: #e5e7eb; margin: 10px 0; }
        .header { display: flex; justify-content: space-between; align-items: baseline; }
        .meta { font-size: 12px; color: #6b7280; }
        .tag { font-size: 12px; color: #374151; }
        .section { margin-top: 10px; }
      `}</style>

      <div className="header">
        <h1>余鑫｜前端开发工程师｜4 年经验｜26 岁</h1>
        <span className="meta">城市：青岛（可调整）</span>
      </div>
      <p className="meta">
        邮箱：your.email@example.com ｜ 微信：your_wechat ｜ GitHub/作品集：your-links
      </p>

      <div className="divider" />

      <h2>个人概要</h2>
      <ul>
        <li>
          专注医疗物联网与工业互联网前端，熟悉
          React/Vue/Angular/Next.js，云端集成（AWS/Firebase/Vertex AI）。
        </li>
        <li>
          具备 Web3 实战：ERC‑4337 Gasless 市场与 ERC‑721 足球卡 NFT
          市场，前后端联动、合约测试与部署闭环。
        </li>
      </ul>

      <h2>技术栈</h2>
      <p className="tag">前端框架：React、Vue3、Angular、Next.js、React Native、Taro、Expo</p>
      <p className="tag">语言与工具：JavaScript、TypeScript、RxJS</p>
      <p className="tag">
        后端与服务：Node.js、Serverless（AWS Lambda/Firebase Functions/微信云函数）
      </p>
      <p className="tag">云与 AI：AWS IoT Core/Amplify、Firebase/Vertex AI、微信云开发</p>
      <p className="tag">可视化：D3.js、Victory、ECharts</p>
      <p className="tag">Web3：Solidity/Hardhat、Wagmi/Viem、ERC‑4337</p>

      <h2>核心成就</h2>
      <ul>
        <li>国际医疗创新竞赛冠军（EloCare，获新加坡政府约 1000 万人民币资助）。</li>
      </ul>

      <h2>项目经历（精选）</h2>
      <div className="section">
        <h3>（一）ERC‑4337 Gasless Market（React/Next.js/Solidity/Viem/Node.js/Hardhat，2025）</h3>
        <ul>
          <li>
            实现 VerifyingPaymaster + 服务端 EIP‑712 赞助 UserOperation，赞助失败自动回退 EOA。
          </li>
          <li>
            后端：Node.js 本地/服务端签名路由与意图校验；合约支持 EIP‑2981 版税；Hardhat 测试覆盖
            95%（示例值，可按实际调整）。
          </li>
        </ul>
      </div>
      <div className="section">
        <h3>（二）Web3 足球卡 NFT 市场（React/Next.js/Solidity/Viem/Node.js/Hardhat，2025）</h3>
        <ul>
          <li>
            基于 ERC‑721
            搭建球星卡市场，打通铸造/上架/购买/取消/提现完整闭环，前后端与合约一致集成。
          </li>
          <li>Hardhat 测试部署联调。</li>
        </ul>
      </div>
      <div className="section">
        <h3>（三）D‑VesselKeeper 船舶管理系统（Vue3，2024.04–2025.01）</h3>
        <ul>
          <li>使用 WebWorker 解耦复杂计算，主线程响应 ≤200ms；vee‑validate 支持复杂自定义表单。</li>
          <li>服务 30+ 船舶公司，管理资产 &gt;50 亿元；获 ClassNK 中国首张创新认证。</li>
        </ul>
      </div>
      <div className="section">
        <h3>（四）EloCare 智能药盒（React/RN/AWS/微信云，2020.10–2022.01）</h3>
        <ul>
          <li>
            支撑 2000+ 设备实时交互；提醒算法提升服药依从性 +65%；云函数高并发提醒，错误率
            &lt;0.5%。
          </li>
          <li>与养老机构合作并获政府资助约 1000 万人民币。</li>
        </ul>
      </div>

      <h2>工作经历</h2>
      <ul>
        <li>青岛儒海船舶工程有限公司（2022.02–2025.06）— 主导工业互联网平台前端。</li>
        <li>深习科技（深圳）（2020.10–2022.01）— 从 0 到 1 搭建医疗 IoT 平台。</li>
      </ul>

      <div className="divider" />

      <div className="no-print mt-4 text-sm text-gray-600">
        提示：按键 Ctrl+P（或浏览器菜单 → 打印），选择“保存为 PDF”，纸张尺寸 A4，边距“默认/自定义
        16mm”，即可生成一页 PDF 简历。
      </div>
    </main>
  );
}
