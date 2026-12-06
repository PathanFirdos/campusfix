# data/ (all fake demo data)

| File | What it is | Used by |
|---|---|---|
| org_chart.csv | 27 fake people and who reports to whom | db seed, routing agent, Spring Boot escalation |
| categories.csv | 13 categories with handler roles, escalation levels, deadlines | routing agent, Spring Boot |
| sample_complaints_50.csv | 50 test complaints (30 English, 10 Hindi, 10 Marathi) with the correct category and handler | routing accuracy test |
| duplicate_pairs.csv | 20 same-issue pairs and 10 look-alike pairs | duplicate detection test |
| placement_docs/ | 5 dummy placement documents | LangChain FAQ assistant |

## Routing rule
A complaint goes to the manager (reports_to) of the person it is about, never to that person.
If no person is named, the first_handler_role from categories.csv is used.

## Notes
- All names are role-based demo names. No real person or real college document is used.
- CSV files are saved as UTF-8 with BOM so Excel shows Hindi and Marathi correctly. In Python use encoding="utf-8-sig" (pandas: pd.read_csv(path, encoding="utf-8-sig")). If you edit in Excel, save as "CSV UTF-8", not plain "CSV".
- Hostel Wi-Fi complaints are filed under FAC_WIFI.
