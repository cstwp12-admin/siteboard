---
title: Reports
nav_order: 4
---
# Weekly and monthly reports
*Generate report* builds an A4 report from the reports in the period: cover, summary, reporting matrix, works by category, progress by zone and chainage, structures referenced, weather, RFI references, site remarks, planned works and a photographic record with sign-off boxes.

1. Choose *Weekly*, *Monthly* or *Custom period* (from – to) and the period. With more than one team, choose a team or *All teams* (the report then shows a *Reporting by team* table and labels each person with the team).
2. Open *Sections to include* and tick the sections you want. The sign-off block (prepared / checked / reviewed by) is a section too, and each of its boxes can be left out. The presets are *Internal – everything*, *For SOR / contractor* (no compliance figures, no sign-off) and *Brief* (summary, works and photos).
3. *Hide days with no report* removes the red “x”, the compliance percentages and anyone who did not submit, for a report shared outside the team. Your section choices are remembered.
4. Fill in the report number, prepared / checked names and the planned works.
5. Choose the photos (or let SiteBoard pick) and press **Build report**.
6. Check the preview, then **Download PDF**, **Download Word**, **Open in new tab** or **Send via WhatsApp**.

The PDF is made directly by SiteBoard, so it has a proper file name (for example `CST-WSR-2026-W43 Weekly Site Progress Report (19-25 Oct 2026).pdf`), fixed A4 margins, page numbers in the footer and a header on every page. Photos are placed at their original resolution from the SDR PDF. The Word file has the same content and can be edited before it is issued.

A **logo** can be added to the cover in Settings. The report is generated on your computer; nothing is uploaded.

*Export Excel* (top of most pages) saves the period's activities, submissions, RFIs, weather and observations as a workbook.

## Sharing the matrix and overview
- On *Submissions* press **Share / save matrix…**; on *Overview* press **Share / save overview…**. A preview image is made for the period chosen at the top of the page. **Share matrix + map…** opens the Map and combines the matrix with the current map view and filters.
- The description is written for you (period, compliance, who has no report on which days) and can be edited. Choose **Send via WhatsApp**, **Download image** (PNG), **Download PDF** or **Copy image**.
- The full selected period is retained. For more than 62 days, the matrix is divided into date-labelled pages of up to 31 days. Preview and PDF include every page; image download and WhatsApp prepare all image pages. **Copy first page** copies only the first page when there are several. A matrix plus map share adds the map after the matrix pages.
- PDF exports preserve the image proportions and split tall images across pages when necessary. The accompanying description is included in full on separate PDF pages.
- On a computer WhatsApp cannot receive the image from a web page: SiteBoard downloads it and opens WhatsApp, and you attach it with the paperclip (or paste it if you used *Copy image*).

## Selected evidence and focused reports

Open **Share & focused report**, or start from **Photos**, a structure drawer, or **Map**. Choose **Statistics / overview**, **Photos with captions**, or **Focused work report**. Set dates, team, personnel, categories, zones, structure(s), chainage interval, side, observations or text. Multiple choices in one filter mean any of those values; different filters apply together.

Press **Apply filters** and check the source records and unique-item count. Structure filters use the same code, manual assignment and chainage matching as the structure board; ambiguous matches remain labelled. Chainage filters match overlapping intervals. Text matches are shown explicitly for review.

For statistics, choose key figures, categories, chainage coverage, reporter names, structures, data checks and a daily chart. Compound activities may appear in multiple categories; unique-item totals remain separate. Weather is context from selected source reports, not a determination of disruption or delay. Personnel compliance remains in the matrix/overview share view, where dates and personnel can be selected independently from work activities.

For a focused report, use a quick category preset (for example Earthworks) or select custom filters. Observation options distinguish the SDR Observation status, any remarks, and Open/Monitoring/Closed follow-up states. Choose the report sections and photographic record. PDF and Word use the same selected dataset; excluding photographs does not change the work-item statistics. Earlier/latest photos can be selected and ordered for comparison.

Press **Prepare preview** before downloading or sharing. Changing parameters clears the old output. Focused PDF and Word reports include all selected photographs with no fixed photo-count cap. Photos are loaded progressively in small chunks; progress and **Cancel preparation** remain available. Large documents still need more time and memory, especially during final PDF/Word packing. Cancellation takes effect at a processing checkpoint and never publishes an incomplete file.

For individual photo sharing, select a numbered **Sharing batch** of up to 20 photos, or use **Prepare next photo batch**. All selected photos remain selected; captions and original-photo filenames retain their global numbering. For example, 200 selected photos form ten batches: 1–20 through 181–200. This batch size is a SiteBoard processing choice, not a WhatsApp requirement. Long caption sheets may produce additional pages; an **Attachment part** selector divides individual downloads/shares into groups of up to 20 files. PDF download includes the complete prepared batch. To put all selected photos into one document, use **Focused work report**.

If a source photo cannot be read, reconnect the folder and retry, or explicitly exclude that photo. Missing images block the focused export with a source-specific message. Sharing hands files to the system share sheet where supported; desktop browsers download files and copy captions for manual WhatsApp attachment. SiteBoard cannot verify delivery or automatically assign separate captions inside WhatsApp.

## Opening, commenting and sending
- In *Report files*, click a report reference, then **Open PDF** to read the original SDR PDF in a browser tab straight from your folder.
- **Comment / send via WhatsApp** (same panel), the **Comment…** button on each item and **Send…** in *Observations* open the message composer with the details filled in.
- *Messages & memo* holds the composer for Monitoring, Observation, Action needed, Follow-up and General messages, the internal memo designer, and a record of what was sent.
- On a phone the file goes straight into WhatsApp. On a computer WhatsApp cannot receive a file from a web page, so SiteBoard downloads the file and opens WhatsApp; attach it with the paperclip.

## Data quality and reminders
*Data quality* scores every report from 0 to 100% from simple checks: a photo on every item, chainage given, activity from the SDR list, status given, remarks for observations, GPS on photos, photo taken on the report date, weather recorded, file dated within 3 days of the work and no reading warnings. Checks that do not apply (for example GPS on older reports) are left out. The page lists the score by person and the reports with issues.

The *reminder queue* collects missing reports of expected personnel, reports below 80% and photo issues for the selected period. **Remind…** drafts one WhatsApp message per person and marks the items as sent; mark them done or ignore them when settled.

*Photo checks* list photos taken on another date than the report, photo times outside 06:00–20:00 and the same photo file used twice. **Find look-alike photos** compares the images themselves and shows possible duplicate pairs side by side; mark a pair *Not a duplicate* to hide it.

## Rain-day register
*Rain-day register* lists the days with rain from the AM/PM weather and wet-condition items, with the works affected and who reported. Set each day to *Rain day (full)*, *Rain day (half)* or *Not affected* and add a note. The register can be downloaded as CSV, appears in generated reports (section *Rain-day register*) and is shared with the team through the settings file.
