# AI Project — Diagrams (SVG → Figma)

Bộ sơ đồ vector (tên ngữ nghĩa, tránh mã G* trên hình). Dùng cho docs / FigJam / Figma.

**Hub sản phẩm:** [`../README.md`](../README.md)

## Poster tổng quát (SoT hình)

| File | Ghi chú |
|------|---------|
| **`ai-operating-flow.jpg`** | Sơ đồ quy trình gắn trong README gốc và hub AI Project (kiến trúc đề xuất, có subgraph) |
| **`00-overview-poster.svg`** / **`.png`** | Vòng đời nghiệp vụ + LangGraph runtime + RAG + Gate/Materialize |
| Build | `node _build-overview-analytics-style.js` rồi (tuỳ chọn) raster PNG |

**Quy tắc:** không dùng AI image gen cho chữ Việt; chỉ SVG (và PNG render từ SVG). Mermaid FigJam: ưu tiên nhãn English.

## FigJam (board)

Board: [Atrium AI Project diagrams](https://www.figma.com/board/3Qto5HuaLK7BYUelA0tYdo)

| # | Diagram trên board |
|---|-------------------|
| **00 overview poster** | Poster tổng (lifecycle + runtime + RAG + Gate) |
| **01 product backbone** | Workflow sản phẩm Two-Phase HITL |
| **02 layers A/B/C** | Workflow / Agent / Governance |
| **03 services HITL** | project vs AI planning · Hybrid HITL 3 SoT |
| **04 WHAT whatPhaseGraph** | prepareWhat → selectTools → … → metaGate → scoreCompleteness |
| **05 HOW howPhaseGraph** | prepareHow → selectTools → assemble → scoreCompleteness → finalize |
| **06 Pattern B sec subgraph** | START → secPipeline → applyShared → END |
| **07 RAG pipeline** | Hybrid retrieve / fusion |

## Files trong repo

| File | Nội dung |
|------|----------|
| `ai-operating-flow.jpg` | Ảnh sơ đồ quy trình (README) — kiến trúc đề xuất |
| `00-overview-poster.svg` (+ `.png`) | **Tổng quát** — SoT poster |
| `01-product-backbone.svg` | Luồng sản phẩm + feedback Gate |
| `02-layers-abc.svg` | Quan hệ Layer A / B / C |
| `03-services-hitl.svg` | project vs AI planning · Hybrid HITL |
| `04-what-langgraph.svg` | `whatPhaseGraph` (code SoT) |
| `05-how-langgraph.svg` | `howPhaseGraph` (code SoT) |
| `06-pattern-b-subgraph.svg` | sectionSubgraphs Pattern B |
| `07-rag-pipeline.svg` | Data / RAG pipeline |
| `_build-overview-analytics-style.js` | Generate `00-overview-poster.svg` |
| `_build-what-and-patternb.js` | Generate WHAT / Pattern B (khi cần) |

Ảnh raster phụ (`02-03-layers-services-raster.jpg`, `04-05-what-how-raster.jpg`, …) chỉ tham chiếu lịch sử — **ưu tiên SVG**.

## Map tên ngữ nghĩa (docs G*)

| Cũ (docs) | Tên trên sơ đồ |
|-----------|----------------|
| G19 | Snapshot |
| G2/G3 | INPUT / Normalize |
| G7 | RAG / contextPackage |
| G13 | Feasibility (whole-plan) |
| G15 | Checkpoint |
| G17/G18 | selectTools / sectionSubgraphs / plainTools |
| (HOW) | wbsCheckpoint — sau plainTools |
| (WHAT) | frCheckpoint — sau WhatFrTool |
| G20 | Materialize |
| Gate1/2 | Gate 1 / Gate 2 |

## Regenerate overview

```bash
cd docs/ai-project/diagrams
node _build-overview-analytics-style.js
# PNG (nếu có magick / inkscape):
# magick 00-overview-poster.svg 00-overview-poster.png
```
