import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseFeaturedDeals, parseStoreOffers, parseStoreSearch, storeOfferTarget, validStoreGameId, validStoreQuery } from '../desktop/integrations/store'

test('store search validates queries and filters untrusted game metadata', () => {
  assert.throws(() => validStoreQuery('a'))
  assert.throws(() => validStoreQuery('a\nquery'))
  assert.throws(() => validStoreGameId('../1'))
  const games = parseStoreSearch([
    { gameID: '36', external: 'Portal 2', steamAppID: '620', thumb: 'https://shared.fastly.steamstatic.com/store/620.jpg' },
    { gameID: '37', external: 'Other', steamAppID: '../../x', thumb: 'https://evil.example/tracker' },
    { gameID: '../3', external: 'Bad' },
  ])
  assert.equal(games.length, 2)
  assert.equal(games[0].steamId, '620')
  assert.equal(games[1].image, null)
  assert.equal(games[1].steamId, null)
})

test('featured deals skip invalid or inactive offers and retain the lowest listed sample per game', () => {
  const stores = [{ storeID: '1', storeName: 'Steam', isActive: 1 }, { storeID: '7', storeName: 'GOG', isActive: 1 }, { storeID: '9', storeName: 'Old', isActive: 0 }]
  const rows = [
    { gameID: '42', title: 'Example', storeID: '1', salePrice: '5.00', normalPrice: '20.00' },
    { gameID: '42', title: 'Example', storeID: '7', salePrice: '4.00', normalPrice: '20.00' },
    { gameID: '42', title: 'Example', storeID: '9', salePrice: '1.00', normalPrice: '20.00' },
    { gameID: '43', title: 'No discount', storeID: '1', salePrice: '20.00', normalPrice: '20.00' },
    { gameID: '../bad', title: 'Invalid', storeID: '1', salePrice: '1.00', normalPrice: '20.00' },
  ]
  const result = parseFeaturedDeals(rows, stores, 123)
  assert.equal(result.fetchedAt, 123)
  assert.equal(result.deals.length, 1)
  assert.equal(result.deals[0].store, 'GOG')
  assert.equal(result.deals[0].price, 4)
  assert.equal(result.deals[0].discount, 80)
})

test('store offers are sorted, calculate genuine discounts and allow only returned links', () => {
  const stores = [{ storeID: '1', storeName: 'Steam', isActive: 1 }, { storeID: '7', storeName: 'GOG', isActive: 1 }, { storeID: '9', storeName: 'Inactive', isActive: 0 }]
  const details = { info: { title: 'Game', steamAppID: '620' }, cheapestPriceEver: { price: '1.25', date: 1600000000 }, deals: [
    { storeID: '1', dealID: 'AAA%3D', price: '9.99', retailPrice: '9.99' },
    { storeID: '7', dealID: 'BBB%2F%3D', price: '4.99', retailPrice: '9.99' },
    { storeID: '9', dealID: 'CCC%3D', price: '0.01', retailPrice: '9.99' },
    { storeID: '1', dealID: 'bad%0A', price: '0.01', retailPrice: '9.99' },
    { storeID: '1', dealID: 'AAA%3D', price: '9.99', retailPrice: '9.99' },
  ] }
  const result = parseStoreOffers('36', details, stores)
  assert.equal(result.historicalLow, 1.25)
  assert.equal(result.historicalAt, 1600000000000)
  assert.deepEqual(result.offers.map(offer => [offer.store, offer.price, offer.discount]), [['GOG', 4.99, 50], ['Steam', 9.99, 0]])
  assert.equal(storeOfferTarget(result, result.offers[0].id), 'https://www.cheapshark.com/redirect?dealID=BBB%2F%3D')
  assert.equal(storeOfferTarget(result, result.offers[1].id), 'https://www.cheapshark.com/redirect?dealID=AAA%3D')
  assert.throws(() => storeOfferTarget(result, 'https://evil.example'))
  assert.throws(() => storeOfferTarget({ ...result, fetchedAt: Date.now() - 31 * 60 * 1000 }, result.offers[0].id))
  assert.throws(() => parseStoreOffers('36', {}, stores))
})
