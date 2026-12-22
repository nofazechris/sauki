# Nigeria: market notes for USSD stablecoin payments

Researched 2026-12-16 from public reporting. Most figures come from press coverage of primary
reports (NCC, CBN, GSMA, Chainalysis, EFInA). Where sources disagree it says so. Check the
primary report before quoting a number publicly.

## The short version

Nigeria has **over 200 million active mobile lines**. Yet about **140 million people live under
mobile broadband coverage and still do not use mobile internet**, mostly because smartphones
and data cost too much. USSD already carries **hundreds of millions of banking transactions a
year**. Nigeria also ranks third in the world for grassroots crypto adoption, and stablecoin demand tracks the
naira's fall. Digital dollars over USSD, which works on any phone with no data, sit right
where these trends meet.

## Key numbers

| Fact | Figure | Source |
|---|---|---|
| Active mobile lines | ~200 million (Sept 2026); MTN ~104.6m, Airtel ~68m | NCC data via [Innovation Village](https://innovation-village.com/nigerias-mobile-subscriptions-rebound-to-200-million-as-mtn-and-airtel-tighten-market-dominance/), [BusinessDay](https://businessday.ng/technology/article/nigeria-nears-190m-mobile-lines-as-data-demand-surges/) |
| Mobile internet usage gap | ~140 million people covered by mobile broadband but not using it (2025), up from ~120m in 2023 | GSMA State of Mobile Internet Connectivity 2026 via [Nairametrics](https://nairametrics.com/2026/09/17/nigeria-accounts-for-140-million-mobile-internet-usage-gap-gsma-says/), [TechNext](https://technext24.com/news/140-m-nigerians-not-using-mobile-internet-gsma/) |
| Smartphone internet use | GSMA said in early 2025 that only ~19% of Nigerians use mobile internet on a smartphone, plus ~8% on smart feature phones | [Nairametrics](https://nairametrics.com/2025/02/03/mobile-internet-usage-60-of-nigerians-with-4g-coverage-dont-use-mobile-internet-gsma/) |
| Rural vs urban | 33% of rural adults use mobile internet vs 66% urban (2025 survey; other write-ups give 28% / 61%) | [Innovation Village](https://innovation-village.com/gsma-warns-growing-device-costs-deepen-nigerias-mobile-internet-usage-gap/) |
| USSD banking volume | 669.55 million USSD transactions in 2025, +20.89% (CBN 2025 Annual Report, as reported). That is about 1.4% of all 47.9 billion e-payments that year, so USSD is widely used but not the main channel. 2023: 630.6m transactions worth ₦4.84 trillion | 2025: [Leadership](https://leadership.ng/e-payments-hit-n3-46quadrillion-amid-143-4m-pan-african-transactions-cbn/); 2023: [Guardian editorial](https://guardian.ng/opinion/editorial/consumers-should-not-be-punished-for-failed-ussd-transactions/) |
| Crypto activity | $38.1 billion (July 2025 – June 2026), down 3%; second in Sub-Saharan Africa after South Africa ($39.3 billion). Third in Chainalysis' 2026 grassroots adoption index. The 2025 report gave ~$92.1 billion for July 2024 – June 2025, which doesn't fit a 3% fall, so never quote the two together | [Chainalysis 2026](https://www.chainalysis.com/blog/sub-saharan-africa-crypto-adoption-2026/), [Chainalysis 2025](https://www.chainalysis.com/reports/2025-geography-of-cryptocurrency-report/), [Chainalysis blog](https://www.chainalysis.com/blog/subsaharan-africa-crypto-adoption-2025/), [TechNext](https://technext24.com/2025/09/12/nigeria-fuels-ssa-205bn-crypto-surge/) |
| Why stablecoins | Chainalysis found small-to-medium stablecoin inflows in Nigeria track naira depreciation in near real time | [Chainalysis blog](https://www.chainalysis.com/blog/subsaharan-africa-crypto-adoption-2025/) |
| Financial exclusion | 21% of adults financially excluded (EFInA A2F 2026); 53% in the poorest fifth vs 1% in the richest | [Vanguard](https://www.vanguardngr.com/2026/09/nigerias-financial-exclusion-falls-to-21-as-poverty-deepens-gap-efina/), [allAfrica](https://allafrica.com/stories/202609170107.html) |

## Who the users are

- **People with basic or feature phones, or without data.** GSMA reports basic phones are the
  main device for 40% of Nigerian women vs 29% of men ([TechNext](https://technext24.com/industry-analysis/mobile-gender-gap-report-2025-gsma/)).
- **Traders, transport workers, farmers, small shop owners and POS/agent operators.** They
  already pay and get paid with bank USSD codes such as *737# and *894#.
- **Families receiving money from abroad or from cities**, who want to hold value in dollars
  rather than a falling naira.

## Things to plan for (not needed for the Testnet demo)

1. **USSD cost to users.** Since 2021 a USSD banking session costs ₦6.98. In 2025 the CBN and
   NCC moved to "End User Billing": the phone network deducts the charge from airtime
   ([NCC FAQ](https://ncc.gov.ng/frequently-asked-questions/end-user-billing-eub-policy-ussd-banking-transactions-nigeria),
   [TechCabal](https://techcabal.com/2025/06/10/why-telcos-will-now-deduct-ussd-charges-from-your-airtime/)).
   Reports differ on whether that is fully in force; check before launch. Banks and telcos have
   fought for years over unpaid USSD fees (hundreds of billions of naira).
2. **Regulation.** The Investments and Securities Act 2025 puts digital assets that are
   securities under the SEC. In August 2026 the SEC published *draft* digital asset rules with
   stablecoin tiers (foreign-currency-backed stablecoins need 120% reserves, and foreign
   stablecoins need SEC recognition and a local representative). The CBN separately regulates
   non-security virtual assets, including stablecoins
   ([Aluko & Oyebode](https://aluko-oyebode.com/wp-content/uploads/2026/09/Nigeria-Digital-Asset-Regulatory-Reset.pdf),
   [Mariblock](https://www.mariblock.com/stories/nigerias-sec-proposes-stricter-rules-for-digital-asset-firms),
   [Olaniwun Ajayi](https://www.olaniwunajayi.net/blog/sec-proposed-rules-digital-virtual-assets-2026/)).
   The rules are drafts and secondary summaries; a live launch needs a licence or a licensed
   partner and legal advice.
3. **Short code access.** Live USSD codes come through an aggregator and need approval from the
   phone networks (MTN, Airtel, Glo, 9mobile). Crypto-related services may face extra scrutiny.
4. **Cash in and cash out** (naira ↔ USDC) is the first thing users and judges will ask about.
   It is out of scope for this MVP. Stellar anchors are the natural route later.
5. **SIM-swap fraud** is common. The app already requires a PIN for every payment and locks
   after repeated wrong PINs.
