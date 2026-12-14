const fs = require('fs');
let s = fs.readFileSync('apps/api/src/ai-agent/ai-agent.service.ts', 'utf8');

// Exact pattern from the file
const oldCode = `// Detect purchase intent
    const purchaseKeywords = ['comprar', 'quiero', 'producto', 'pedir', 'orden', 'buy', 'order', 'price', 'precio', 'cuanto cuesta', 'cuánto cuesta'];
    const hasPurchaseIntent = purchaseKeywords.some((k) => containsKeyword(ctx.incomingText, [k]));

    if (hasPurchaseIntent) {
      const productRows = await this.getProductsForAgent(ctx.tenantId);
      const allowedMedia = await this.getAllowedMedia(ctx.tenantId, config, productRows);
      const systemPrompt = this.buildSystemPromptSale(config, ctx.contact, allowedMedia, productRows);
      const llm = await this.callLlm(systemPrompt, '', ctx.incomingText, config);
      if (llm) {
        const decision = this.sanitizeDecision(llm, allowedMedia, config);
        // Override reply and actions to sale flow
        return {
          reply: decision.reply,
          actions: decision.actions,
          handoff: false,
          markOptOut: false,
        };
      }
    }`;

const newCode = `// Detect purchase intent
    const purchaseKeywords = ['comprar', 'quiero', 'producto', 'pedir', 'orden', 'buy', 'order', 'price', 'precio', 'cuanto cuesta', 'cuánto cuesta'];
    const hasPurchaseIntent = purchaseKeywords.some((k) => containsKeyword(ctx.incomingText, [k]));

    // Automatic greeting and product inquiry message
    const greetingMessage = '¡Excelente elección! Tenemos una promoción de tres unidades. ¿Qué colores y tallas deseas?';

    if (hasPurchaseIntent) {
      const productRows = await this.getProductsForAgent(ctx.tenantId);
      const allowedMedia = await this.getAllowedMedia(ctx.tenantId, config, productRows);
      const systemPrompt = this.buildSystemPromptSale(config, ctx.contact, allowedMedia, productRows);
      const llm = await this.callLlm(systemPrompt, '', ctx.incomingText, config);
      if (llm) {
        const decision = this.sanitizeDecision(llm, allowedMedia, config);
        // Override reply and actions to sale flow
        return {
          reply: decision.reply,
          actions: decision.actions,
          handoff: false,
          markOptOut: false,
        };
      }
      // If LLM fails, send automatic greeting
      return {
        reply: greetingMessage,
        actions: [],
        handoff: false,
        markOptOut: false,
      };
    }`;

if (s.includes(oldCode)) {
  s = s.replace(oldCode, newCode);
  fs.writeFileSync('apps/api/src/ai-agent/ai-agent.service.ts', s);
  console.log('Automatic messages integrated successfully');
} else {
  console.log('Could not find the target code pattern');
  // Show what's around purchase keywords
  const idx = s.indexOf('const purchaseKeywords');
  if (idx > 0) {
    console.log('Found at', idx);
    console.log(s.substring(idx, idx+300).replace(/\\n/g, '\\\\n'));
  }
}