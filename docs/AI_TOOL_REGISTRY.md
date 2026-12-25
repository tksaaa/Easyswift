# Agent tools

Generated from the code by `npm run docs:generate`. Do not edit by hand. Source: `apps/worker/src/ai/tools.ts` and `actions.ts`.

Every tool has a strict input schema, needs `ai.use` plus the permissions shown, and runs as the person who asked. A tool the person may not use is not offered to the model, and is refused if the model asks for it anyway. There is no tool for SQL, shell commands, files on a server, arbitrary addresses or Cloudflare.

## Tools (67)

| Kind | Meaning |
|---|---|
| read | Reads records |
| research | Reads public web pages. Only when web research is switched on |
| artifact | Makes a file |
| draft | Makes a private draft |
| proposal | Can only make an approval card |

| Tool | Does | Kind | Also needs | Approval | Outside cost |
|---|---|---|---|---|---|
| `get_business_summary` | Bookings, cars, revenue, profit, capacity and customers for a period next to the period before. | read | analytics.read |  | — |
| `get_today_bookings` | Bookings on today's operations board: open, washing, completed, cars, areas and what waits for payment or review. | read | orders.read |  | — |
| `get_addon_performance` | Which extras are requested most. | read | analytics.read |  | — |
| `get_outside_area_bookings` | Bookings outside Al Amrah by district, with exceptions and those waiting for an area check. | read | analytics.read, geo.read |  | — |
| `get_order_statistics` | Booking counts, cancellations, visits with several cars and on-time rate. | read | orders.read |  | — |
| `get_customer_statistics` | Customer groups, repeat rate and customers at risk. Counts only. | read | customers.read, analytics.read |  | — |
| `get_revenue_report` | Revenue over time, without VAT. | read | finance.read |  | — |
| `get_expense_report` | Recorded expenses by category. | read | finance.read |  | — |
| `get_profitability_report` | Margin of each service after VAT, materials and labour, using recorded sales. | read | finance.read, analytics.read |  | — |
| `get_vat_summary` | VAT included in completed sales, month by month. Information for the accountant, not a tax return. | read | finance.read |  | — |
| `get_subscription_statistics` | Active, waiting, used and ended subscriptions, the renewal rate and who can renew. | read | growth.read |  | — |
| `get_geographic_demand` | Bookings by district. | read | analytics.read, geo.read |  | — |
| `get_zone_performance` | Bookings, travel and results by zone. | read | analytics.read, geo.read |  | — |
| `get_fleet_capacity` | Realistic number of cars per day, what is booked and what is left. | read | workforce.read |  | — |
| `get_fleet_performance` | Work done by each service vehicle. | read | workforce.read, analytics.read |  | — |
| `get_team_availability` | Which teams are on, who is available, and their load on a day. | read | workforce.read |  | — |
| `get_employee_performance` | Compares employees by completed visits, time and rating. | read | workforce.read, analytics.read |  | — |
| `get_service_performance` | Which services sell most. | read | analytics.read |  | — |
| `get_whatsapp_insights` | What customers write on WhatsApp, read by fixed rules: requests, price questions without a booking, services asked for, busy hours, regulars gone quiet, chats waiting for a reply and reply time. Totals only, no names or message text. These are not recorded sales. | read | whatsapp.read |  | — |
| `get_demand_pattern` | Busiest weekdays in the last 90 days and a forecast. | read | analytics.read |  | — |
| `get_service_catalog` | Current services, prices and subscription plans. The only source for prices. | read | catalog.read |  | — |
| `get_business_configuration` | Hours, wash time, area rule, VAT and other rules from the settings. | read |  |  | — |
| `analyze_vehicle_expansion` | Second-vehicle decision: recorded use, realistic capacity, 1/2/3 vehicle scenarios and break-even. Costs come only from what the owner entered; never supply them yourself. | read | analytics.read, workforce.read |  | — |
| `analyze_area_rule` | Effect of the minimum number of cars outside Al Amrah and of other minimums. Changes nothing. | read | analytics.read, geo.read |  | — |
| `analyze_business_hours` | Effect of different opening hours on recorded bookings and capacity. | read | analytics.read |  | — |
| `get_growth_ideas` | Areas that stand out, with the evidence behind each. | read | analytics.read, geo.read |  | — |
| `search_knowledge` | Searches uploaded company documents and returns quoted passages with their place in the file. | read |  |  | — |
| `get_project_memory` | Notes the owner approved for the long term, most relevant first. | read |  |  | — |
| `analyze_uploaded_file` | Reads a file attached to this conversation: columns, totals and a preview for spreadsheets, text for documents. | read |  |  | — |
| `find_customer` | Finds a customer record by name or phone and returns its id. Personal details stay on the user's screen. | read | customers.read |  | — |
| `find_orders` | Finds bookings by reference, day or status and returns ids. | read | orders.read |  | — |
| `search_web` | Searches public web pages. Never include customer names, phones or other private details. | research |  |  | search price |
| `retrieve_public_source` | Reads one public web page. Private pages, logins and social networks are refused. | research |  |  | — |
| `compare_public_competitor_information` | Searches public information about up to 4 named businesses and lists the price mentions it saw, each with its source. | research |  |  | search price |
| `research_marketing_ideas` | Searches public sources for marketing ideas on a topic. | research |  |  | search price |
| `summarize_market_research` | Saves a research summary. Every finding must name a source that was read in this task. | artifact |  |  | — |
| `generate_business_report` | Builds an Excel management report from recorded data. Choose sections. | artifact | analytics.read |  | — |
| `generate_pdf_report` | Builds a PDF management report from recorded data. Choose sections. | artifact | analytics.read |  | — |
| `generate_csv_export` | Saves the first table of this answer as CSV that opens in Excel. | artifact |  |  | — |
| `generate_marketing_plan` | Saves a marketing plan. Give sections; if none are given, a plain plan is built from recorded data. | artifact |  |  | — |
| `generate_campaign_brief` | Saves a campaign brief: goal, audience, message, channels, measures. | artifact |  |  | — |
| `generate_social_caption` | Creates Arabic and English captions with hashtags as an editable draft. Prices, terms and offers must come from get_service_catalog; anything else is refused. | artifact |  |  | — |
| `generate_image` | Creates a branded advert: the official logo and exact text are placed by the system. Set ai_background only if the user asked for a generated picture; that uses a paid provider. Prices, terms and offers must come from get_service_catalog; anything else is refused. | artifact |  |  | provider price |
| `generate_storyboard` | Creates a video project: concept, script, timed scenes and subtitles. This is a plan, not a finished video. Prices, terms and offers must come from get_service_catalog; anything else is refused. | artifact |  |  | — |
| `generate_video` | Asks for a short vertical clip from the connected video provider for an existing video project. Always needs approval of the cost first. | artifact |  | `media.generate` | provider price |
| `generate_voiceover` | Asks for a synthetic voice to read the project's Arabic script. Needs approval of the cost first. Never imitates a real person. | artifact |  | `media.generate` | provider price |
| `edit_creative_project` | Changes the text of an existing project as a new version. Prices, terms and offers must come from get_service_catalog; anything else is refused. | artifact |  |  | — |
| `create_content_calendar` | Writes a content plan for the coming days. It is a plan only: nothing is scheduled or published. | artifact |  |  | — |
| `identify_eligible_customer_segment` | Counts customers who may be messaged, with the reasons others were left out. Consent and opt-outs are always applied. | read | customers.read |  | — |
| `draft_whatsapp_message` | Writes a WhatsApp text for a person to copy or send themselves. Sends nothing. | draft |  |  | — |
| `prepare_whatsapp_campaign` | Prepares a campaign with exact recipients and approved templates, then asks the owner. Sends nothing. | proposal | customers.read, whatsapp.write | `whatsapp.campaign` | — |
| `send_approved_whatsapp_message` | Asks for approval to send one reply to one customer. It is sent only after the owner approves the exact text. | proposal | customers.read, whatsapp.write | `whatsapp.message` | — |
| `publish_approved_instagram_content` | Asks for approval to publish a finished creative project on one Instagram account. | proposal |  | `social.publish` | — |
| `publish_approved_tiktok_content` | Asks for approval to publish a finished video on TikTok. A person chooses who can see it. | proposal |  | `social.publish` | — |
| `draft_booking` | Creates a booking draft for an existing customer. Staff still confirm it. | draft | orders.write |  | — |
| `suggest_team_assignment` | Ranks who could take each unassigned booking of a day. Assigns nothing. | read | orders.read, workforce.read |  | — |
| `suggest_route_plan` | Compares visiting orders for a day by distance and time. Moves no appointment. | read | orders.read, geo.read |  | — |
| `suggest_travel_fee` | What the trip of one booking costs, as a suggestion for the manager. | read | orders.read |  | — |
| `propose_travel_fee` | Asks for approval to set a booking's travel fee. | proposal | orders.travel_fee | `order.travel_fee` | — |
| `propose_booking_confirmation` | Asks for approval to confirm a booking. | proposal | orders.write | `order.confirm` | — |
| `propose_price_change` | Asks for approval of a new service price from a date. | proposal | catalog.write | `price.change` | — |
| `propose_customer_correction` | Asks for approval to correct a customer's name, phone, language or source. | proposal | customers.write | `customer.update` | — |
| `propose_configuration_change` | Asks for approval to change one business setting. Agent limits, privacy and addresses are locked. | proposal | settings.write | `settings.update` | — |
| `propose_area_rule_change` | Asks for approval to change the minimum cars inside or outside Al Amrah. | proposal | geo.write | `rule.update` | — |
| `propose_subscription_plan` | Asks for approval to add a subscription plan. | proposal | growth.write | `plan.create` | — |
| `export_customer_list` | Asks for approval to export eligible customers with phone numbers to a private Excel file. | proposal | customers.read, data.export | `data.export` | — |
| `remember` | Suggests something worth keeping for later conversations. The owner decides whether it is kept. Never customer details. | draft |  |  | — |

## Actions that wait for a person (13)

Only someone with `ai.approve` can approve, and that person also needs the permissions shown.

| Action | What it is | Needs | May be edited on the card |
|---|---|---|---|
| `customer.update` | Customer correction | customers.write | name, phone, language, source |
| `data.export` | Customer data export | customers.read, data.export |  |
| `media.generate` | Paid media |  | prompt, seconds, model, voice |
| `order.confirm` | Booking confirmation | orders.write |  |
| `order.travel_fee` | Travel fee | orders.travel_fee | amount_minor, reason |
| `plan.create` | New subscription plan | growth.write | name_en, name_ar, credits, price_minor, valid_days, max_vehicles |
| `price.change` | Price change | catalog.write | price_minor, effective_from |
| `rule.update` | Area rule change | geo.write | min_inside, min_outside |
| `settings.update` | Setting change | settings.write | value |
| `social.publish` | Social post |  | connection_id, caption, privacy, allow_comment, allow_duet, allow_stitch, brand_content |
| `spend.authorize` | Spending limit |  | cap_micros |
| `whatsapp.campaign` | WhatsApp campaign | customers.read, whatsapp.write | name, inactive_days, segment, zone_id, template_ar, template_en |
| `whatsapp.message` | WhatsApp message | customers.read, whatsapp.write | text |
