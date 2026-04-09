# Web Crawler API

A simple Node.js API using Express and Puppeteer to crawl websites and save their HTML content to files.

## Features

- Crawls SPA, SSR, and PWA websites using Puppeteer
- Saves crawled HTML to local files

## Installation

1. Install dependencies:
   ```bash
   npm install
   ```

## Usage

1. Start the server:
   ```bash
   npm start
   ```

2. Trigger crawling:
   - GET `http://localhost:3000/crawl`
   - This will crawl the hardcoded URLs and save HTML files in the project directory.