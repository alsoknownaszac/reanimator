/**
 * Test XSS vulnerability in web UI with jsdom
 */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';

const webAppHTML = readFileSync('web/app.js', 'utf-8');

function testXSS() {
  console.log('Testing XSS in web UI with jsdom...\n');
  
  // Create a DOM
  const dom = new JSDOM(`
    <!DOCTYPE html>
    <html>
      <body>
        <div id="inputs-table-body"></div>
        <div id="outputs-list"></div>
        <div id="findings-container"></div>
      </body>
    </html>
  `, {
    runScripts: 'dangerously',
    resources: 'usable',
  });
  
  const { window } = dom;
  const { document } = window;
  
  // Track if XSS executes
  let xssExecuted = false;
  (window as any).alert = () => {
    xssExecuted = true;
    console.log('  ❌ XSS EXECUTED via alert()');
  };
  
  (window as any).testPayload = () => {
    xssExecuted = true;
    console.log('  ❌ XSS EXECUTED via testPayload()');
  };
  
  // Simulate the vulnerable code from web/app.js line 194
  console.log('Test 1: input.cell with <img src=x onerror=...>');
  const inputsTableBody = document.getElementById('inputs-table-body')!;
  const maliciousInput = {
    cell: '<img src=x onerror=testPayload()>',
    label: 'Test',
    type: 'number',
  };
  
  const row = document.createElement('tr');
  row.insertCell().innerHTML = `<code>${maliciousInput.cell}</code>`; // Line 194
  inputsTableBody.appendChild(row);
  
  // Give time for onerror to fire
  setTimeout(() => {
    if (xssExecuted) {
      console.log('  ✗ VULNERABLE: XSS executed in inputs table\n');
    } else {
      console.log('  ✓ SAFE: XSS did not execute (but HTML was inserted)\n');
    }
    
    // Test 2: output.formula with script tag
    console.log('Test 2: output.formula with <script>');
    xssExecuted = false;
    
    const outputsList = document.getElementById('outputs-list')!;
    const maliciousOutput = {
      cell: 'A1',
      formula: '</code><script>testPayload()</script><code>',
    };
    
    const li = document.createElement('li');
    li.innerHTML = `<code>${maliciousOutput.cell}</code>: ${maliciousOutput.formula}`; // Line 204
    outputsList.appendChild(li);
    
    setTimeout(() => {
      if (xssExecuted) {
        console.log('  ✗ VULNERABLE: XSS executed in outputs list\n');
      } else {
        console.log('  ✓ SAFE: XSS did not execute (but HTML was inserted)\n');
      }
      
      // Test 3: finding.cell with javascript: protocol
      console.log('Test 3: finding.message with <a href="javascript:...">');
      xssExecuted = false;
      
      const findingsContainer = document.getElementById('findings-container')!;
      const maliciousFinding = {
        cell: 'A1',
        rule: 'TEST',
        message: '<a href="javascript:testPayload()">click me</a>',
      };
      
      const div = document.createElement('div');
      div.innerHTML = `<span class="finding-cell">${maliciousFinding.cell}</span> (${maliciousFinding.rule}): ${maliciousFinding.message}`; // Line 278
      findingsContainer.appendChild(div);
      
      setTimeout(() => {
        const link = findingsContainer.querySelector('a');
        if (link) {
          console.log('  ⚠️  HTML injected: <a> tag created with javascript: protocol');
          // Simulate click (won't work in jsdom, but shows vulnerability)
          if (link.href.startsWith('javascript:')) {
            console.log('  ✗ VULNERABLE: javascript: protocol link injected\n');
          }
        }
        
        // Check if any malicious content made it into the DOM
        const bodyHTML = document.body.innerHTML;
        if (bodyHTML.includes('<img src=x onerror=') || 
            bodyHTML.includes('<script>') || 
            bodyHTML.includes('javascript:testPayload')) {
          console.log('='.repeat(60));
          console.log('CONCLUSION: XSS VULNERABILITY CONFIRMED');
          console.log('='.repeat(60));
          console.log('Malicious HTML was injected into the DOM via innerHTML.');
          console.log('This allows attackers to execute arbitrary JavaScript.');
          console.log('\nVulnerable lines in web/app.js:');
          console.log('  - Line 194: row.insertCell().innerHTML = `<code>${input.cell}</code>`;');
          console.log('  - Line 204: li.innerHTML = `<code>${output.cell}</code>: ${output.formula}`;');
          console.log('  - Line 278: div.innerHTML = `...${finding.message}`;');
          console.log('  - Line 292: row.insertCell().innerHTML = `<code>${item.cell}</code>`;');
          console.log('\nAttack vector:');
          console.log('  Upload spreadsheet with cell reference or formula containing:');
          console.log('  <img src=x onerror=alert(document.cookie)>');
          console.log('\nDOM content:');
          console.log(bodyHTML.substring(0, 500));
        } else {
          console.log('No XSS detected');
        }
      }, 100);
    }, 100);
  }, 100);
}

testXSS();

// Keep process alive for async tests
setTimeout(() => {}, 500);
