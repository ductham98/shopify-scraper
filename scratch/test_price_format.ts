import { formatCurrencyPrice } from '../lib/currency';

console.log('--- TESTING formatCurrencyPrice ---');

// Case 1: When effectiveTargetCurrency is 'ORIGINAL' (Auto Convert OFF)
console.log('\n[Case 1: Target = ORIGINAL]');
console.log('GBP source 25.00:', formatCurrencyPrice('25.00', 'ORIGINAL', 1.0, 1.0, 'GBP'));
console.log('CAD source 49.99:', formatCurrencyPrice('49.99', 'ORIGINAL', 1.0, 1.0, 'CAD'));
console.log('EUR source 30.00:', formatCurrencyPrice('30.00', 'ORIGINAL', 1.0, 1.0, 'EUR'));
console.log('USD source 19.50:', formatCurrencyPrice('19.50', 'ORIGINAL', 1.0, 1.0, 'USD'));
console.log('AUD source 40.00:', formatCurrencyPrice('40.00', 'ORIGINAL', 1.0, 1.0, 'AUD'));
console.log('VND source 250000:', formatCurrencyPrice('250000', 'ORIGINAL', 1.0, 1.0, 'VND'));

// Case 2: When effectiveTargetCurrency is 'USD' (Auto Convert ON with Wise rate e.g. 1.33)
console.log('\n[Case 2: Target = USD, converted from GBP 25.00 @ 1.33 rate]');
console.log('Converted USD:', formatCurrencyPrice('25.00', 'USD', 1.33, 1.0, 'GBP'));

// Case 3: When effectiveTargetCurrency is empty or undefined
console.log('\n[Case 3: Target empty]');
console.log('Empty target with GBP:', formatCurrencyPrice('25.00', '', 1.0, 1.0, 'GBP'));

