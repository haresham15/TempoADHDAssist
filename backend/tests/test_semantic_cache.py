"""
Unit tests for Tiered Inference & Semantic Caching.
Validates embedding normalization, cosine similarity bounds, and sub-15ms cache lookup.
"""

import pytest
from backend.app.core.semantic_cache import (
    compute_fast_embedding,
    cosine_similarity,
    SemanticCache
)


def test_fast_embedding_normalization():
    emb = compute_fast_embedding("Finish systems programming lab and prep for sync")
    assert len(emb) == 768
    # L2 norm should be approximately 1.0
    norm_sq = sum(x * x for x in emb)
    assert abs(norm_sq - 1.0) < 1e-4


def test_semantic_similarity_matching():
    v1 = compute_fast_embedding("Prepare for team presentation and review slides")
    v2 = compute_fast_embedding("Prepare for team presentation and review slide deck")
    v3 = compute_fast_embedding("Buy groceries and cook dinner tonight")

    sim_similar = cosine_similarity(v1, v2)
    sim_dissimilar = cosine_similarity(v1, v3)

    assert sim_similar > 0.82
    assert sim_similar > sim_dissimilar + 0.40


def test_semantic_cache_hit_latency():
    cache = SemanticCache(similarity_threshold=0.85)
    prompt = "Finish systems programming lab"
    result = {"status": "ok", "nodes": ["compile", "test"]}

    cache.set(prompt, result)

    # Query with slight paraphrase
    hit_result, score, latency_ms = cache.query("Finish systems programming lab now")
    assert hit_result == result
    assert score >= 0.85
    # Sub-15ms requirement
    assert latency_ms < 15.0
