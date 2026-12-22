# Project: store2ucp (working name)

## One line
Make any online store shoppable by AI agents.


## The problem
Online stores are built for humans to browse. AI agents need clean, structured product data and a standard way to access it. Stores that don't offer this may be hard for agents to find or buy from.
there is this protocol called store2ucp that converts your store to something that can be used by https://ucp.dev

## The idea
1. Scrape product details and data from a store (e.g. title, price, stock, images).
2. Turn it into clean, structured data.
3. Expose it through UCP (Universal Commerce Protocol) or an MCP endpoint.
4. AI agents use that to find the sellers' products.


## Who it's for
- Sellers: online merchants who want AI agents to find their products.
- Consumers of the endpoint: AI agents shopping for people.

## What I know so farcad
- I think context.dev can handle most of the scraping/data part.
- I want to talk to merchants and confirm they need this before I build.

## Decided for now
- Protocol: UCP only. No MCP for now.
- Scope: agents only discover product data. No cart, checkout or payments.
- Data source: context.dev scrapes and extracts the product data.
- Freshness: context.dev Monitors watch store pages for changes (e.g. price, stock), then send a webhook or expose a diff, and we update our data.
- Permission: assume we have the merchant's permission to use their store data.

## Not decided yet
- Who pays, and for what (not a focus right now)
- First type of merchant to target
- Tech stack (leave this open, don't suggest one)

## How to work with me
- Be concise, and use concrete examples.
- Challenge weak assumptions; don't just agree with me.
- If you're unsure about UCP, MCP or context.dev, say so or check the docs. Don't guess.

## Your first reply
1. Explain the project back to me in 3-4 sentences.
2. List the 3 riskiest assumptions.
3. Ask me up to 5 questions that would sharpen your understanding.
Then stop and wait for me.