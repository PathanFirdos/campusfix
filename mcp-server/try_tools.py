"""Quick check: call the tool functions directly (no MCP client needed).

Run from C:\\projects\\campusfix:  python mcp-server\\try_tools.py
Only read-only tools are called here. escalate_complaint is tested by hand.
"""
import server

print("find_handler:")
print(server.find_handler("FAC_WIFI", department="Computer"))

print("\nsearch_similar_complaints:")
for r in server.search_similar_complaints("Wi-Fi not working in the library", "FAC_WIFI"):
    print(r)

print("\nget_complaint_status(1):")
print(server.get_complaint_status(1))
