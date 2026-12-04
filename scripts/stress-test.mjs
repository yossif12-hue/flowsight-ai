#!/usr/bin/env node
/** Bounded HTTP load test for FlowSight's server routes; refuses non-loopback targets. */
import { performance } from "node:perf_hooks";

function percentile(values, fraction) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[
    Math.min(ordered.length - 1, Math.floor((ordered.length - 1) * fraction))
  ];
}

function parseArgs(argv) {
  const options = {
    baseUrl: "http://127.0.0.1:3000",
    healthRequests: 100,
    pageRequests: 50,
    concurrency: 10,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!value) throw new Error(`Missing value for ${key}`);
    if (key === "--base-url") options.baseUrl = value;
    else if (key === "--health-requests")
      options.healthRequests = Number(value);
    else if (key === "--page-requests") options.pageRequests = Number(value);
    else if (key === "--concurrency") options.concurrency = Number(value);
    else throw new Error(`Unknown argument: ${key}`);
    index += 1;
  }
  return options;
}

async function runRoute(baseUrl, path, count, concurrency) {
  if (count === 0) {
    console.log(`${path}: skipped (0 requests)`);
    return true;
  }
  let next = 0;
  const results = Array(count);
  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= count) return;
      const start = performance.now();
      try {
        const response = await fetch(new URL(path, baseUrl), {
          signal: AbortSignal.timeout(30_000),
        });
        await response.arrayBuffer();
        results[index] = {
          status: response.status,
          ms: performance.now() - start,
        };
      } catch (error) {
        results[index] = {
          status: 0,
          ms: performance.now() - start,
          error: String(error),
        };
      }
    }
  };
  const started = performance.now();
  await Promise.all(
    Array.from({ length: Math.min(concurrency, count) }, worker)
  );
  const elapsed = (performance.now() - started) / 1000;
  const failures = results.filter(result => result.status !== 200);
  const latencies = results.map(result => result.ms);
  console.log(
    `${path}: requests=${count} workers=${concurrency} ok=${count - failures.length} errors=${failures.length} elapsed_s=${elapsed.toFixed(2)} throughput_rps=${(count / elapsed).toFixed(1)} p50_ms=${percentile(latencies, 0.5).toFixed(1)} p95_ms=${percentile(latencies, 0.95).toFixed(1)} p99_ms=${percentile(latencies, 0.99).toFixed(1)} max_ms=${Math.max(...latencies).toFixed(1)}`
  );
  for (const failure of failures.slice(0, 3))
    console.log(`  error: ${failure.error ?? `HTTP ${failure.status}`}`);
  return failures.length === 0;
}

try {
  const options = parseArgs(process.argv.slice(2));
  const url = new URL(options.baseUrl);
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "::1"].includes(hostname)
  ) {
    throw new Error(
      "Only a local HTTP URL (localhost/127.0.0.1/::1) is allowed."
    );
  }
  const total = options.healthRequests + options.pageRequests;
  if (
    !Number.isInteger(options.healthRequests) ||
    !Number.isInteger(options.pageRequests) ||
    options.healthRequests < 0 ||
    options.pageRequests < 0 ||
    total < 1 ||
    total > 10_000
  ) {
    throw new Error(
      "Request counts must be non-negative integers totaling 1–10,000."
    );
  }
  if (
    !Number.isInteger(options.concurrency) ||
    options.concurrency < 1 ||
    options.concurrency > 100
  ) {
    throw new Error("Concurrency must be an integer from 1 to 100.");
  }
  console.log(`target=${url.origin} total_requests=${total}`);
  const passed =
    (await runRoute(
      url.origin,
      "/api/health",
      options.healthRequests,
      options.concurrency
    )) &&
    (await runRoute(
      url.origin,
      "/",
      options.pageRequests,
      options.concurrency
    ));
  process.exitCode = passed ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
