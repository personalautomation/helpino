# Research notes (as of 2026-12-07)

Mostly third-party sources; anything marked ⚠️ must be verified against official documentation
before it is relied on.

## Competitors

| Who | What | Threat / gap |
|---|---|---|
| [Artur](https://appartur.pt/) | Web app for independentes: computes IVA/IRS/SS from invoices, deadlines, reminders, integrates InvoiceXpress and SS Direta | Closest to the pilot; Portuguese-only (apparently); starts from invoices, not life events |
| [fiz.co](https://fiz.co/en/planos/) | Free certified invoicing; Prime 14.99 €/mo; "Auto" plan automates declarations; fines guarantee | "Do it for me" beats "teach me" for non-technical users |
| [InvoiceXpress](https://invoicexpress.com/seguranca-social/) | Invoicing + automatic SS estimate (2026 values) | Covers "how much to pay" |
| [Rauva](https://support.rauva.com/en/what-is-rauva), Qonto, Finom | Business account + accounting | All-in-one |
| Government | [Calendário fiscal](https://info.portaldasfinancas.gov.pt/pt/apoio_contribuinte/Calendario_fiscal/Pages/default.aspx), portal email notifications, [e-Fatura, Situação Fiscal apps](https://info.portaldasfinancas.gov.pt/pt/apoio_contribuinte/Apps/Pages/Apps_AT_.aspx), [gov.pt guides](https://www.gov.pt/guias/trabalhar-por-conta-propria-guia-para-trabalhadores-independentes/obrigacoes-fiscais-e-pagamentos-impostos-e-contribuicoes) | Free/official but heavy, Portuguese-only |
| [Burobot](https://burobot.lovable.app/), [Portugal Law Intelligence](https://apify.com/marielise.dev/portugal-law-intelligence) | AI guides for Portuguese bureaucracy | Small direct analogues |
| [irs-pt-2026 agent pack](https://skills.lc/PaivaTypeble/irs-pt-2026-agent-pack/paivatypeble-irs-pt-2026-agent-pack-github-skills-irs-portugal-2026-skill-md) | Community AI skill for IRS | "Git repo of skills" idea already exists in embryo |
| [Anchorless](https://anchorless.io/), accountants | Paid done-for-you services | Non-technical users often just pay a person |
| Free ChatGPT + Facebook/Telegram groups | Free, native language | **Main competitor** |

Gap: native-language step-by-step guidance + task-specific reminders + privacy + free.

## AI platforms on free / cheapest plans ⚠️

- **Claude Free:** 1 custom connector (remote MCP by URL); skills available on Free. ([atilab](https://www.atilab.io/blog/how-to-use-the-mcp-claude-free-plan), [demosmith](https://demosmith.ai/blog/claude-connectors-mcp-guide), [XDA](https://www.xda-developers.com/features-claude-used-to-make-you-pay-for-that-are-now-free/))
- **ChatGPT:** Developer mode (custom MCP) on Plus/Pro only; listed directory apps (renamed plugins, July 2026) possibly on all plans; EU status unclear. ([coworker](https://coworker.ai/blog/chatgpt-mcp), [hatchable](https://hatchable.com/articles/how-to-add-an-mcp-server-to-chatgpt))
- **Gemini app:** custom MCP URL reportedly US-only, 18+ (Oct 2026). ([eseospace](https://eseospace.com/blog/ai-apps-that-support-mcp/), [tallyfy](https://tallyfy.com/how-to-list-mcp-server-google-gemini/))
- **Prefilled prompt links:** ChatGPT `?q=` works (~2 KB); Claude `?q=` unreliable; Gemini none. ([OpenAI community](https://community.openai.com/t/query-parameters-in-chatgpt/1027747))
- In-chat apps on all three platforms are MCP-based; MCP Apps is a shared standard for in-chat UI.

## App stores and PWA ⚠️

- **App Store:** $99/yr; fee waiver only for nonprofit/edu/government legal entities in listed countries (Portugal not on the 2020 list). ([Apple](https://developer.apple.com/support/fee-waiver), [iMore](https://www.imore.com/apple-extends-developer-membership-fee-exemptions-australia-canada-and-more))
- **Google Play:** $25 once; new personal accounts need closed test with 12 testers × 14 days. ([Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en-GB))
- **Android developer verification** for sideloaded apps from 2027 globally; free hobbyist tier limited to 20 devices. ([Android Authority](https://www.androidauthority.com/google-sideloading-android-developer-verification-rules-3602811/))
- **iOS PWA:** web push only when installed to Home Screen (16.4+); EU Home Screen apps kept after 2024 reversal. ([WebKit](https://webkit.org/?p=13878), [MacRumors](https://www.macrumors.com/2024/02/15/ios-17-4-web-apps-removed-apple/))

### PWA gaps vs native (to confirm with a device spike)

| Capability | Android | iOS | Mitigation |
|---|---|---|---|
| Action buttons in notifications | ✅ | ❌ ⚠️ | Telegram bot buttons |
| Links open the installed app | ✅ | ❌ opens Safari, separate storage ⚠️ | Server-side state for users with sync |
| System password autofill provider | ❌ | ❌ | Copy-on-approval |
| Automatic OS backup of app data | ❌ | ❌ | Passkey sync + backup file / E2E copy |
| Share target | ✅ | ❌ | File picker |
| Widgets, Siri/Gemini app functions | ❌ | ❌ | — |
| Passkey + PRF | ✅ | ✅ (latest) ⚠️ | — |
| Badging, offline, IndexedDB | ✅ | ✅ | — |

## Pilot facts (trabalhador independente) ⚠️ all to verify on official sources

- SS contribution rate 21.4 % on 70 % of service income; minimum 20 €/month; first 12 months exempt. ([SS guia](https://www.seg-social.pt/ptss/pssd/documento/cmc1xyfxz00dekl2ynxz676sw), [e-konomista](https://www.e-konomista.pt/obrigacoes-trimestrais-na-seguranca-social-freelancers/))
- SS monthly payment: 10th–20th of the following month (single source says 10–20; others "until the 20th").
- SS quarterly declaration: by last day of Jan/Apr/Jul/Oct; filed even with zero income.
- IVA art. 53 exemption: 15,000 € threshold (2025–2026); 18,750 € immediate exit; rules for 15k–18.75k disputed between sources. ([CRN](https://crncontabilidade.pt/blog/isencao-de-iva-motivos-e-quem-tem-direito/), [HVR](https://www.hvrbusinessconsulting.com/pt/blog/isencao-iva-artigo-53-guia-2026))
- IRS withholding by PT companies: 23 % mentioned by one source.
- Free infra limits: Vercel Hobby non-commercial; Supabase Free pauses after ~1 week inactivity.

## Languages

Source: AIMA RMA 2025 annex 7.1 via [howto.pt](https://howto.pt/tools/imigrantes-em-portugal/); total 1,585,854 foreign residents at 31.12.2025.
Top nationalities: Brazil 493,622; Angola 99,050; India 91,405; Ukraine 84,889; Cabo Verde 71,005;
Nepal 56,304 (53,304 per Postal ⚠️); Bangladesh 55,579; Guiné-Bissau 51,935; UK 47,726; Italy 42,418;
Pakistan 42,042; São Tomé 41,800; France 29,794; Germany 26,715; China 26,395; Spain 22,727;
USA 21,293; Russia 20,512; Romania 17,759; Venezuela 17,411; Netherlands 16,154; Mozambique 15,316;
Algeria 14,687; Morocco 13,477; Colombia 13,191.

Proposed 20: pt-PT, pt-BR, English, Spanish, Hindi, Ukrainian, Punjabi ⚠️, Nepali, Bengali, Urdu (RTL),
French, Italian, Arabic (RTL), German, Chinese (Simplified), Russian, Romanian, Dutch, +2 by feedback
(Gujarati, Tamil, Georgian, Tagalog).
