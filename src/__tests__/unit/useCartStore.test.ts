import { describe, it, expect, beforeEach } from 'vitest';
import { useCartStore, CartItem } from '@/store/useCartStore';

const sampleItem: CartItem = {
  productId: 'prod-1',
  name: 'Whey Protein Isolate',
  price: 2500,
  quantity: 1,
  imageUrl: 'https://example.com/whey.jpg',
  flavor: 'Chocolate',
  weight: '1kg',
};

describe('useCartStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useCartStore.setState({ items: [] });
  });

  describe('addItem', () => {
    it('adds a new item to an empty cart', () => {
      useCartStore.getState().addItem(sampleItem);
      const { items } = useCartStore.getState();

      expect(items).toHaveLength(1);
      expect(items[0]).toEqual(sampleItem);
    });

    it('increments quantity if the same productId already exists', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().addItem({ ...sampleItem, quantity: 2 });
      const { items } = useCartStore.getState();

      expect(items).toHaveLength(1);
      expect(items[0].quantity).toBe(3);
    });

    it('does NOT deduplicate by flavor or weight (known limitation)', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().addItem({
        ...sampleItem,
        flavor: 'Vanilla',
        weight: '2kg',
        quantity: 1,
      });
      const { items } = useCartStore.getState();

      // Known limitation: items with same productId but different flavor/weight merge into one entry
      expect(items).toHaveLength(1);
      expect(items[0].quantity).toBe(2);
      expect(items[0].flavor).toBe('Chocolate');
    });
  });

  describe('removeItem', () => {
    it('removes an item by productId', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().removeItem('prod-1');

      expect(useCartStore.getState().items).toHaveLength(0);
    });

    it('does nothing if productId does not exist', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().removeItem('non-existent-id');

      expect(useCartStore.getState().items).toHaveLength(1);
    });
  });

  describe('updateQuantity', () => {
    it('updates quantity of an existing item', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().updateQuantity('prod-1', 5);

      expect(useCartStore.getState().items[0].quantity).toBe(5);
    });

    it('BUG: does not guard against quantity <= 0', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().updateQuantity('prod-1', 0);

      expect(useCartStore.getState().items[0].quantity).toBe(0);

      useCartStore.getState().updateQuantity('prod-1', -3);
      expect(useCartStore.getState().items[0].quantity).toBe(-3);
    });
  });

  describe('clearCart', () => {
    it('empties the cart completely', () => {
      useCartStore.getState().addItem(sampleItem);
      useCartStore.getState().addItem({ ...sampleItem, productId: 'prod-2', name: 'Creatine' });
      useCartStore.getState().clearCart();

      expect(useCartStore.getState().items).toEqual([]);
    });
  });

  describe('getTotal', () => {
    it('returns 0 for an empty cart', () => {
      expect(useCartStore.getState().getTotal()).toBe(0);
    });

    it('returns correct sum of price * quantity for multiple items', () => {
      useCartStore.getState().addItem({ ...sampleItem, price: 2500, quantity: 2 });
      useCartStore.getState().addItem({
        ...sampleItem,
        productId: 'prod-2',
        price: 1000,
        quantity: 3,
      });

      expect(useCartStore.getState().getTotal()).toBe(8000);
    });

    it('handles floating point prices correctly', () => {
      useCartStore.getState().addItem({ ...sampleItem, price: 19.99, quantity: 2 });
      useCartStore.getState().addItem({
        ...sampleItem,
        productId: 'prod-2',
        price: 0.1,
        quantity: 1,
      });

      expect(useCartStore.getState().getTotal()).toBeCloseTo(40.08, 2);
    });
  });
});
