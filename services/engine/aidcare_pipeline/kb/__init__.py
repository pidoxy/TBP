"""Knowledge-base pipeline (WP-29): sources → chunks → lexical (BM25) index with citations, age/sex awareness and a
relevance score that supports the honest "no matching standing order" answer. Pure Python; dense retrieval is an optional add-on."""
CHUNKER_VERSION = "4"   # 4: standing orders as table rows (nso_layout), de-hyphenated
