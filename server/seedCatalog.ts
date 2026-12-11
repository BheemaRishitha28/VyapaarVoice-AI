export interface SeedSupplier {
  id: string;
  name: string;
  phone: string;
  email: string;
  channel: string;
  location: string;
  deliveryInfo: string;
  notes: string;
}

export interface SeedBrand {
  id: string;
  name: string;
  manufacturer: string;
  parentCompany: string;
  categoryFocus: string;
  isFood: boolean;
}

export interface SeedProduct {
  sku: string;
  name: string;
  brand: string;
  manufacturer: string;
  category: string;
  subcategory: string;
  variant: string;
  packSize: string;
  unit: string;
  localNames: string;
  quantity: number;
  minStock: number;
  maxStock: number;
  reorderQty: number;
  purchasePrice: number;
  sellingPrice: number;
  supplierId: string;
  altSupplierId?: string;
  isFood: boolean;
}

export const SEED_SUPPLIERS: SeedSupplier[] = [
  {
    id: 'SUP-01',
    name: 'Sri Traders',
    phone: '+91 98490 11220',
    email: 'orders@sritraders.in',
    channel: 'WhatsApp',
    location: 'Begum Bazar, Hyderabad',
    deliveryInfo: 'Same-day dispatch before 2 PM',
    notes: 'Staples, grains, pulses, atta, sugar & spices wholesale',
  },
  {
    id: 'SUP-02',
    name: 'Annapurna Oil & Staples',
    phone: '+91 98491 55660',
    email: 'dispatch@annapurnaoils.in',
    channel: 'WhatsApp',
    location: 'Katedan Industrial Area, Hyderabad',
    deliveryInfo: 'Next-morning delivery',
    notes: 'Cooking oils, ghee, rice bran & mustard oil distributor',
  },
  {
    id: 'SUP-03',
    name: 'Lakshmi FMCG Distributors',
    phone: '+91 99890 77881',
    email: 'sales@lakshmifmcg.in',
    channel: 'WhatsApp',
    location: 'Secunderabad',
    deliveryInfo: '24-hour delivery',
    notes: 'Biscuits, instant foods, chocolates & packaged snacks',
  },
  {
    id: 'SUP-04',
    name: 'Deccan Dairy & Cold Chain',
    phone: '+91 98482 33445',
    email: 'supply@deccandairy.in',
    channel: 'SMS',
    location: 'Uppal, Hyderabad',
    deliveryInfo: 'Daily morning 6 AM cold van',
    notes: 'Dairy, butter, paneer, curd, bread & fresh produce',
  },
  {
    id: 'SUP-05',
    name: 'Balaji Beverages & Snacks',
    phone: '+91 97012 44889',
    email: 'orders@balajibev.in',
    channel: 'WhatsApp',
    location: 'Kukatpally, Hyderabad',
    deliveryInfo: 'Within 24 hours',
    notes: 'Soft drinks, juices, tea, coffee & namkeen',
  },
  {
    id: 'SUP-06',
    name: 'Metro Hygiene & Home Mart',
    phone: '+91 90001 66778',
    email: 'orders@metrohygiene.in',
    channel: 'Email',
    location: 'Balanagar, Hyderabad',
    deliveryInfo: '48-hour wholesale dispatch',
    notes: 'Personal care, detergents, home cleaning & household utilities',
  },
];

export const SEED_BRANDS: SeedBrand[] = [
  { id: 'BRD-01', name: 'Aashirvaad', manufacturer: 'ITC Limited', parentCompany: 'ITC Limited', categoryFocus: 'Grains, Atta, Spices & Salt', isFood: true },
  { id: 'BRD-02', name: 'Fortune', manufacturer: 'Adani Wilmar Limited', parentCompany: 'Adani Wilmar Limited', categoryFocus: 'Cooking Oils, Rice, Atta & Pulses', isFood: true },
  { id: 'BRD-03', name: 'Tata Sampann', manufacturer: 'Tata Consumer Products Limited', parentCompany: 'Tata Group', categoryFocus: 'Pulses, Spices & Staples', isFood: true },
  { id: 'BRD-04', name: 'India Gate', manufacturer: 'KRBL Limited', parentCompany: 'KRBL Limited', categoryFocus: 'Basmati & Brown Rice', isFood: true },
  { id: 'BRD-05', name: 'Daawat', manufacturer: 'LT Foods Limited', parentCompany: 'LT Foods Limited', categoryFocus: 'Basmati Rice', isFood: true },
  { id: 'BRD-06', name: 'Saffola', manufacturer: 'Marico Limited', parentCompany: 'Marico Limited', categoryFocus: 'Cooking Oils, Oats & Honey', isFood: true },
  { id: 'BRD-07', name: 'Patanjali', manufacturer: 'Patanjali Foods / Ayurved Ltd', parentCompany: 'Patanjali', categoryFocus: 'Staples, Ghee, Honey & Personal Care', isFood: true },
  { id: 'BRD-08', name: 'Amul', manufacturer: 'Gujarat Cooperative Milk Marketing Federation (GCMMF)', parentCompany: 'GCMMF (Amul)', categoryFocus: 'Dairy, Butter, Cheese & Chocolates', isFood: true },
  { id: 'BRD-09', name: 'Mother Dairy', manufacturer: 'Mother Dairy Fruit & Vegetable Pvt Ltd', parentCompany: 'NDDB', categoryFocus: 'Dairy & Ghee', isFood: true },
  { id: 'BRD-10', name: 'Nandini', manufacturer: 'Karnataka Milk Federation (KMF)', parentCompany: 'KMF', categoryFocus: 'Dairy & Ghee', isFood: true },
  { id: 'BRD-11', name: 'Heritage', manufacturer: 'Heritage Foods Limited', parentCompany: 'Heritage Foods', categoryFocus: 'Milk, Curd & Dairy', isFood: true },
  { id: 'BRD-12', name: 'Arokya', manufacturer: 'Hatsun Agro Product Limited', parentCompany: 'Hatsun Agro', categoryFocus: 'Milk & Curd', isFood: true },
  { id: 'BRD-13', name: 'Parle', manufacturer: 'Parle Products Pvt Ltd', parentCompany: 'Parle Products', categoryFocus: 'Biscuits, Rusk & Confectionery', isFood: true },
  { id: 'BRD-14', name: 'Britannia', manufacturer: 'Britannia Industries Limited', parentCompany: 'Wadia Group', categoryFocus: 'Biscuits, Bread, Cake & Dairy', isFood: true },
  { id: 'BRD-15', name: 'Sunfeast', manufacturer: 'ITC Limited', parentCompany: 'ITC Limited', categoryFocus: 'Biscuits & Pasta', isFood: true },
  { id: 'BRD-16', name: "Haldiram's", manufacturer: 'Haldiram Snacks Pvt Ltd', parentCompany: "Haldiram's", categoryFocus: 'Namkeen, Snacks & Sweets', isFood: true },
  { id: 'BRD-17', name: 'Bikaji', manufacturer: 'Bikaji Foods International Ltd', parentCompany: 'Bikaji Foods', categoryFocus: 'Bhujia & Namkeen', isFood: true },
  { id: 'BRD-18', name: 'Balaji', manufacturer: 'Balaji Wafers Pvt Ltd', parentCompany: 'Balaji Wafers', categoryFocus: 'Chips & Namkeen', isFood: true },
  { id: 'BRD-19', name: 'MTR', manufacturer: 'Orkla India Pvt Ltd', parentCompany: 'Orkla ASA', categoryFocus: 'Spices, Instant Mixes & Vermicelli', isFood: true },
  { id: 'BRD-20', name: 'Gits', manufacturer: 'Gits Food Products Pvt Ltd', parentCompany: 'Gits Food', categoryFocus: 'Ready-to-Cook & Ghee', isFood: true },
  { id: 'BRD-21', name: 'Maggi', manufacturer: 'Nestlé India Limited', parentCompany: 'Nestlé S.A.', categoryFocus: 'Instant Noodles, Sauces & Soups', isFood: true },
  { id: 'BRD-22', name: 'Knorr', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Soups & Noodles', isFood: true },
  { id: 'BRD-23', name: 'Coca-Cola', manufacturer: 'Hindustan Coca-Cola Beverages Pvt Ltd', parentCompany: 'The Coca-Cola Company', categoryFocus: 'Beverages', isFood: true },
  { id: 'BRD-24', name: 'Pepsi', manufacturer: 'Varun Beverages Limited', parentCompany: 'PepsiCo', categoryFocus: 'Beverages', isFood: true },
  { id: 'BRD-25', name: 'Thums Up', manufacturer: 'Hindustan Coca-Cola Beverages Pvt Ltd', parentCompany: 'The Coca-Cola Company', categoryFocus: 'Soft Drinks', isFood: true },
  { id: 'BRD-26', name: 'Sprite', manufacturer: 'Hindustan Coca-Cola Beverages Pvt Ltd', parentCompany: 'The Coca-Cola Company', categoryFocus: 'Soft Drinks', isFood: true },
  { id: 'BRD-27', name: 'Fanta', manufacturer: 'Hindustan Coca-Cola Beverages Pvt Ltd', parentCompany: 'The Coca-Cola Company', categoryFocus: 'Soft Drinks', isFood: true },
  { id: 'BRD-28', name: 'Real', manufacturer: 'Dabur India Limited', parentCompany: 'Dabur India', categoryFocus: 'Fruit Juices', isFood: true },
  { id: 'BRD-29', name: 'Tropicana', manufacturer: 'Varun Beverages / PepsiCo India', parentCompany: 'PepsiCo', categoryFocus: 'Fruit Juices', isFood: true },
  { id: 'BRD-30', name: 'Cadbury', manufacturer: 'Mondelez India Foods Pvt Ltd', parentCompany: 'Mondelez International', categoryFocus: 'Chocolates & Health Drinks', isFood: true },
  { id: 'BRD-31', name: 'Nestlé', manufacturer: 'Nestlé India Limited', parentCompany: 'Nestlé S.A.', categoryFocus: 'Coffee, Chocolates & Dairy', isFood: true },
  { id: 'BRD-32', name: 'Everest', manufacturer: 'Everest Food Products Pvt Ltd', parentCompany: 'Everest Spices', categoryFocus: 'Spices & Masalas', isFood: true },
  { id: 'BRD-33', name: 'Tata Salt', manufacturer: 'Tata Consumer Products Limited', parentCompany: 'Tata Group', categoryFocus: 'Salt & Essentials', isFood: true },
  { id: 'BRD-34', name: 'Kissan', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Ketchup, Jam & Squashes', isFood: true },
  { id: 'BRD-35', name: "Lay's", manufacturer: 'PepsiCo India Holdings Pvt Ltd', parentCompany: 'PepsiCo', categoryFocus: 'Potato Chips', isFood: true },
  { id: 'BRD-36', name: 'Bisleri', manufacturer: 'Bisleri International Pvt Ltd', parentCompany: 'Bisleri', categoryFocus: 'Packaged Drinking Water', isFood: true },
  { id: 'BRD-37', name: 'Red Label', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Tea', isFood: true },
  { id: 'BRD-38', name: 'Dabur', manufacturer: 'Dabur India Limited', parentCompany: 'Dabur India', categoryFocus: 'Honey, Hair Oil & Toothpaste', isFood: true },
  { id: 'BRD-39', name: 'Dove', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Personal Care', isFood: false },
  { id: 'BRD-40', name: 'Lux', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Bath Soaps', isFood: false },
  { id: 'BRD-41', name: 'Lifebuoy', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Bath Soaps', isFood: false },
  { id: 'BRD-42', name: 'Surf Excel', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Detergents', isFood: false },
  { id: 'BRD-43', name: 'Rin', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Detergents', isFood: false },
  { id: 'BRD-44', name: 'Vim', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Dishwash', isFood: false },
  { id: 'BRD-45', name: 'Harpic', manufacturer: 'Reckitt Benckiser (India) Pvt Ltd', parentCompany: 'Reckitt', categoryFocus: 'Toilet Cleaners', isFood: false },
  { id: 'BRD-46', name: 'Dettol', manufacturer: 'Reckitt Benckiser (India) Pvt Ltd', parentCompany: 'Reckitt', categoryFocus: 'Antiseptic & Soaps', isFood: false },
  { id: 'BRD-47', name: 'Colgate', manufacturer: 'Colgate-Palmolive (India) Ltd', parentCompany: 'Colgate-Palmolive', categoryFocus: 'Oral Care', isFood: false },
  { id: 'BRD-48', name: 'Closeup', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Oral Care', isFood: false },
  { id: 'BRD-49', name: 'Himalaya', manufacturer: 'Himalaya Wellness Company', parentCompany: 'Himalaya Wellness', categoryFocus: 'Personal Care', isFood: false },
  { id: 'BRD-50', name: 'Godrej', manufacturer: 'Godrej Consumer Products Ltd', parentCompany: 'Godrej Group', categoryFocus: 'Soaps, Repellents & Cleaners', isFood: false },
  { id: 'BRD-51', name: 'Nivea', manufacturer: 'Nivea India Pvt Ltd', parentCompany: 'Beiersdorf', categoryFocus: 'Skin Care & Deodorants', isFood: false },
  { id: 'BRD-52', name: 'Clinic Plus', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Shampoo', isFood: false },
  { id: 'BRD-53', name: 'Sunsilk', manufacturer: 'Hindustan Unilever Limited', parentCompany: 'Unilever', categoryFocus: 'Shampoo', isFood: false },
  { id: 'BRD-54', name: 'Head & Shoulders', manufacturer: 'Procter & Gamble Hygiene & Health Care Ltd', parentCompany: 'Procter & Gamble', categoryFocus: 'Shampoo', isFood: false },
  { id: 'BRD-55', name: 'Lizol', manufacturer: 'Reckitt Benckiser (India) Pvt Ltd', parentCompany: 'Reckitt', categoryFocus: 'Floor Cleaners', isFood: false },
  { id: 'BRD-56', name: 'Duracell', manufacturer: 'Duracell India', parentCompany: 'Berkshire Hathaway', categoryFocus: 'Batteries', isFood: false },
  { id: 'BRD-57', name: 'Cello', manufacturer: 'Cello World Limited', parentCompany: 'Cello', categoryFocus: 'Household Containers & Crockery', isFood: false },
  { id: 'BRD-58', name: 'Fresh Farm Produce', manufacturer: 'Local Mandi Direct', parentCompany: 'Direct Farm Sourcing', categoryFocus: 'Fruits & Vegetables', isFood: true },
  { id: 'BRD-59', name: 'Sri Kirana Loose', manufacturer: 'Shop Bulk Packaging', parentCompany: 'Local Wholesale', categoryFocus: 'Loose Staples & Essentials', isFood: true },
];

type TupleDef = [
  name: string,
  brand: string,
  manufacturer: string,
  category: string,
  subcategory: string,
  variant: string,
  packSize: string,
  unit: string,
  localNames: string,
  qty: number,
  min: number,
  pPrice: number,
  sPrice: number,
  supId: string,
  isFood: boolean,
  altSupId?: string
];

const RAW_PRODUCTS: TupleDef[] = [
  // A. GRAINS AND STAPLES
  ['Select Atta', 'Aashirvaad', 'ITC Limited', 'Grains & Staples', 'Atta', 'Select', '5 kg', 'packets', 'Godhuma Pindi, Atta', 4, 8, 255, 295, 'SUP-01', true],
  ['Select Atta', 'Aashirvaad', 'ITC Limited', 'Grains & Staples', 'Atta', 'Select', '10 kg', 'packets', 'Godhuma Pindi, Atta', 6, 5, 495, 560, 'SUP-01', true],
  ['Shudh Chakki Atta', 'Aashirvaad', 'ITC Limited', 'Grains & Staples', 'Atta', 'Shudh Chakki', '5 kg', 'packets', 'Godhuma Pindi, Wheat Flour', 9, 6, 225, 260, 'SUP-01', true],
  ['Shudh Chakki Atta', 'Aashirvaad', 'ITC Limited', 'Grains & Staples', 'Atta', 'Shudh Chakki', '1 kg', 'packets', 'Godhuma Pindi', 15, 10, 48, 56, 'SUP-01', true],
  ['Chakki Fresh Atta', 'Fortune', 'Adani Wilmar Limited', 'Grains & Staples', 'Atta', 'Chakki Fresh', '5 kg', 'packets', 'Atta, Wheat Flour', 8, 5, 218, 250, 'SUP-01', true, 'SUP-02'],
  ['Sona Masoori Rice', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Grains & Staples', 'Rice', 'Sona Masoori', '1 kg', 'kg', 'Biyyam, Rice, Chawal, బియ్యం', 6, 15, 52, 62, 'SUP-01', true],
  ['Sona Masoori Rice', 'Fortune', 'Adani Wilmar Limited', 'Grains & Staples', 'Rice', 'Sona Masoori', '5 kg', 'packets', 'Biyyam, Rice', 7, 6, 295, 340, 'SUP-01', true],
  ['Classic Basmati Rice', 'India Gate', 'KRBL Limited', 'Grains & Staples', 'Basmati Rice', 'Classic', '5 kg', 'packets', 'Basmati Biyyam, Basmati Chawal', 5, 4, 620, 710, 'SUP-01', true],
  ['Super Basmati Rice', 'India Gate', 'KRBL Limited', 'Grains & Staples', 'Basmati Rice', 'Super', '1 kg', 'packets', 'Basmati Biyyam', 12, 8, 128, 150, 'SUP-01', true],
  ['Rozana Super Basmati Rice', 'Daawat', 'LT Foods Limited', 'Grains & Staples', 'Basmati Rice', 'Rozana Super', '5 kg', 'packets', 'Basmati Rice', 6, 5, 410, 470, 'SUP-01', true],
  ['Brown Basmati Rice', 'India Gate', 'KRBL Limited', 'Grains & Staples', 'Brown Rice', 'Weight Watchers Special', '1 kg', 'packets', 'Brown Rice, Dumbu Biyyam', 6, 4, 145, 170, 'SUP-01', true],
  ['Idli Rice', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Grains & Staples', 'Idli Rice', 'Parboiled', '1 kg', 'kg', 'Idli Biyyam', 18, 10, 44, 52, 'SUP-01', true],
  ['Whole Wheat', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Grains & Staples', 'Wheat', 'Sharbati', '1 kg', 'kg', 'Godhumalu, Gehu', 20, 10, 38, 46, 'SUP-01', true],
  ['Maida', 'Fortune', 'Adani Wilmar Limited', 'Grains & Staples', 'Maida', 'Refined', '500 g', 'packets', 'Maida Pindi', 14, 8, 24, 30, 'SUP-01', true],
  ['Bombay Rava (Sooji)', 'MTR', 'Orkla India Pvt Ltd', 'Grains & Staples', 'Rava & Sooji', 'Bombay Rava', '500 g', 'packets', 'Rava, Sooji, Upma Rava', 12, 8, 32, 38, 'SUP-01', true],
  ['Besan (Gram Flour)', 'Tata Sampann', 'Tata Consumer Products Limited', 'Grains & Staples', 'Besan', '100% Chana Dal', '500 g', 'packets', 'Senaga Pindi, Besan', 10, 6, 54, 65, 'SUP-01', true],
  ['Corn Flour', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Grains & Staples', 'Corn Flour', 'Fine', '200 g', 'packets', 'Mokka Jonna Pindi', 11, 6, 22, 28, 'SUP-01', true],
  ['Thick Poha', 'Tata Sampann', 'Tata Consumer Products Limited', 'Grains & Staples', 'Poha', 'Thick', '500 g', 'packets', 'Atukulu, Poha', 14, 8, 38, 46, 'SUP-01', true],
  ['Ragi Flour', 'Patanjali', 'Patanjali Foods / Ayurved Ltd', 'Grains & Staples', 'Millets & Flours', 'Ragi', '500 g', 'packets', 'Ragi Pindi, Finger Millet', 9, 5, 36, 44, 'SUP-01', true],
  ['Jowar Flour', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Grains & Staples', 'Millets & Flours', 'White Jowar', '1 kg', 'kg', 'Jonna Pindi, Jowar', 8, 5, 48, 58, 'SUP-01', true],
  ['Bajra Grains', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Grains & Staples', 'Millets & Flours', 'Whole Bajra', '1 kg', 'kg', 'Sajjalu, Bajra', 10, 5, 42, 52, 'SUP-01', true],
  ['Organic Quinoa', 'Tata Sampann', 'Tata Consumer Products Limited', 'Grains & Staples', 'Millets & Flours', 'White Quinoa', '500 g', 'packets', 'Quinoa', 4, 4, 165, 195, 'SUP-01', true],
  ['Broken Wheat Dalia', 'Patanjali', 'Patanjali Foods / Ayurved Ltd', 'Grains & Staples', 'Dalia', 'Roasted Dalia', '500 g', 'packets', 'Godhuma Rava, Dalia', 9, 6, 35, 42, 'SUP-01', true],

  // B. PULSES AND DAL
  ['Unpolished Toor Dal', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Toor Dal', 'Unpolished', '1 kg', 'packets', 'Kandi Pappu, Toor Dal, పప్పు', 14, 8, 148, 175, 'SUP-01', true],
  ['Toor Dal Loose', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Pulses & Dal', 'Toor Dal', 'Grade A', '1 kg', 'kg', 'Kandi Pappu, Pappu', 16, 10, 132, 155, 'SUP-01', true],
  ['Yellow Moong Dal', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Moong Dal', 'Unpolished', '1 kg', 'packets', 'Pesara Pappu, Moong Dal', 10, 6, 128, 152, 'SUP-01', true],
  ['Urad Dal (Split)', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Urad Dal', 'White Split', '1 kg', 'packets', 'Minapa Pappu, Urad Dal', 9, 6, 142, 168, 'SUP-01', true],
  ['Chana Dal', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Chana Dal', 'Unpolished', '1 kg', 'packets', 'Senaga Pappu, Chana Dal', 11, 6, 92, 110, 'SUP-01', true],
  ['Masoor Dal', 'Fortune', 'Adani Wilmar Limited', 'Pulses & Dal', 'Masoor Dal', 'Red Split', '1 kg', 'packets', 'Erra Kandi Pappu, Masoor Dal', 8, 5, 104, 125, 'SUP-01', true],
  ['Whole Green Gram', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Pulses & Dal', 'Green Gram', 'Whole Moong', '1 kg', 'kg', 'Pesalu, Whole Moong', 12, 6, 112, 132, 'SUP-01', true],
  ['Whole Black Gram', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Pulses & Dal', 'Black Gram', 'Whole Urad Gota', '1 kg', 'kg', 'Minumulu, Black Gram', 9, 5, 136, 160, 'SUP-01', true],
  ['Kashmiri Rajma', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Rajma', 'Red Rajma', '500 g', 'packets', 'Rajma, Kidney Beans', 7, 5, 82, 98, 'SUP-01', true],
  ['Desi Kala Chana', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Chickpeas', 'Brown Chana', '1 kg', 'packets', 'Sanagalu, Kala Chana', 10, 6, 88, 105, 'SUP-01', true],
  ['White Peas (Safed Matar)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Pulses & Dal', 'Peas', 'Dry White', '1 kg', 'kg', 'Tella Batani, White Peas', 7, 5, 84, 100, 'SUP-01', true],
  ['Green Peas (Dry)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Pulses & Dal', 'Peas', 'Dry Green', '500 g', 'packets', 'Pachha Batani, Green Peas', 8, 5, 52, 64, 'SUP-01', true],
  ['Kabuli Chana', 'Tata Sampann', 'Tata Consumer Products Limited', 'Pulses & Dal', 'Kabuli Chana', 'Bold', '1 kg', 'packets', 'Kabuli Sanagalu, Chickpeas', 6, 5, 148, 175, 'SUP-01', true],

  // C. COOKING OILS AND GHEE
  ['Sunlite Refined Sunflower Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Sunflower Oil', 'Sunlite Refined', '1 L', 'packets', 'Nune, Sunflower Oil, Tel, నూనె', 3, 10, 126, 145, 'SUP-02', true, 'SUP-01'],
  ['Sunlite Refined Sunflower Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Sunflower Oil', 'Sunlite Refined', '5 L', 'cans', 'Nune, Sunflower Oil', 4, 4, 625, 710, 'SUP-02', true],
  ['Gold Multisource Edible Oil', 'Saffola', 'Marico Limited', 'Cooking Oils & Ghee', 'Blended Oil', 'Gold', '1 L', 'packets', 'Saffola Gold, Nune', 8, 6, 158, 182, 'SUP-02', true],
  ['Active Refined Cooking Oil', 'Saffola', 'Marico Limited', 'Cooking Oils & Ghee', 'Blended Oil', 'Active', '1 L', 'packets', 'Saffola Active, Nune', 6, 5, 144, 165, 'SUP-02', true],
  ['Filtered Groundnut Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Groundnut Oil', 'Filtered', '1 L', 'packets', 'Verusenaga Nune, Peanut Oil', 7, 5, 168, 195, 'SUP-02', true],
  ['Physically Refined Rice Bran Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Rice Bran Oil', 'Health', '1 L', 'packets', 'Rice Bran Nune', 6, 5, 135, 155, 'SUP-02', true],
  ['Kachi Ghani Mustard Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Mustard Oil', 'Kachi Ghani', '1 L', 'bottles', 'Aava Nune, Sarso Tel', 8, 5, 148, 172, 'SUP-02', true],
  ['Pure Coconut Oil', 'Patanjali', 'Patanjali Foods / Ayurved Ltd', 'Cooking Oils & Ghee', 'Coconut Oil', 'Virgin Edible', '500 ml', 'bottles', 'Kobbari Nune, Coconut Oil', 9, 5, 140, 165, 'SUP-02', true],
  ['Til (Sesame) Oil', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Cooking Oils & Ghee', 'Sesame Oil', 'Cold Pressed', '500 ml', 'bottles', 'Nuvvula Nune, Gingelly Oil', 6, 4, 155, 185, 'SUP-02', true],
  ['Refined Soyabean Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Soybean Oil', 'Refined', '1 L', 'packets', 'Soya Oil', 9, 6, 120, 138, 'SUP-02', true],
  ['Palmolein Oil', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Cooking Oils & Ghee', 'Palm Oil', 'Refined', '1 L', 'packets', 'Pamolien Nune', 12, 8, 96, 112, 'SUP-02', true],
  ['Extra Light Olive Oil', 'Fortune', 'Adani Wilmar Limited', 'Cooking Oils & Ghee', 'Olive Oil', 'Extra Light', '500 ml', 'bottles', 'Olive Oil', 4, 3, 460, 530, 'SUP-02', true],
  ['Pure Cow Ghee', 'Amul', 'GCMMF (Amul)', 'Cooking Oils & Ghee', 'Ghee', 'Pure Cow Ghee', '500 ml', 'jars', 'Neyyi, Ghee', 6, 5, 310, 355, 'SUP-04', true, 'SUP-02'],
  ['Pure Ghee', 'Amul', 'GCMMF (Amul)', 'Cooking Oils & Ghee', 'Ghee', 'Regular Pouch', '1 L', 'packets', 'Neyyi, Ghee', 4, 4, 595, 660, 'SUP-04', true],
  ['Cow Ghee', 'Patanjali', 'Patanjali Foods / Ayurved Ltd', 'Cooking Oils & Ghee', 'Ghee', 'Cow Ghee', '500 ml', 'jars', 'Patanjali Neyyi', 7, 5, 295, 340, 'SUP-02', true],

  // D. SPICES AND MASALAS
  ['Turmeric Powder (Haldi)', 'Aashirvaad', 'ITC Limited', 'Spices & Masalas', 'Turmeric', 'Selam Haldi', '200 g', 'packets', 'Pasupu, Haldi, పసుపు', 14, 8, 52, 64, 'SUP-01', true],
  ['Red Chilli Powder', 'Aashirvaad', 'ITC Limited', 'Spices & Masalas', 'Chilli Powder', 'Guntur Chilli', '200 g', 'packets', 'Kaaram, Mirchi Powder, కారం', 12, 8, 68, 82, 'SUP-01', true],
  ['Coriander Powder (Dhania)', 'Tata Sampann', 'Tata Consumer Products Limited', 'Spices & Masalas', 'Coriander', 'Whole-ground', '200 g', 'packets', 'Dhaniyala Podi, Dhania', 11, 6, 54, 66, 'SUP-01', true],
  ['Whole Cumin (Jeera)', 'Tata Sampann', 'Tata Consumer Products Limited', 'Spices & Masalas', 'Whole Spices', 'Jeera', '100 g', 'packets', 'Jeelakarra, Jeera', 10, 6, 58, 70, 'SUP-01', true],
  ['Mustard Seeds (Rai)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Spices & Masalas', 'Whole Spices', 'Small Black', '200 g', 'packets', 'Aavalu, Rai', 14, 8, 24, 32, 'SUP-01', true],
  ['Black Pepper Whole', 'Everest', 'Everest Food Products Pvt Ltd', 'Spices & Masalas', 'Whole Spices', 'Kali Mirch', '50 g', 'packets', 'Miriyalu, Pepper', 9, 5, 58, 70, 'SUP-01', true],
  ['Green Cardamom', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Spices & Masalas', 'Whole Spices', 'Bold 8mm', '50 g', 'packets', 'Yalakulu, Elaichi', 8, 5, 115, 140, 'SUP-01', true],
  ['Cloves (Laung)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Spices & Masalas', 'Whole Spices', 'Whole Cloves', '50 g', 'packets', 'Lavangalu, Laung', 9, 5, 52, 65, 'SUP-01', true],
  ['Cinnamon Sticks', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Spices & Masalas', 'Whole Spices', 'Dalchini', '50 g', 'packets', 'Dalchina Chekka', 10, 5, 32, 42, 'SUP-01', true],
  ['Garam Masala', 'Everest', 'Everest Food Products Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Garam Masala', '100 g', 'packets', 'Garam Masala', 13, 8, 74, 88, 'SUP-01', true],
  ['Shahi Biryani Masala', 'Everest', 'Everest Food Products Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Shahi Biryani', '50 g', 'packets', 'Biryani Masala', 11, 6, 44, 54, 'SUP-01', true],
  ['Sambar Powder', 'MTR', 'Orkla India Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Traditional Sambar', '200 g', 'packets', 'Sambar Podi', 10, 6, 86, 102, 'SUP-01', true],
  ['Rasam Powder', 'MTR', 'Orkla India Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Rasam', '100 g', 'packets', 'Charu Podi, Rasam Powder', 8, 5, 54, 65, 'SUP-01', true],
  ['Chicken Masala', 'Everest', 'Everest Food Products Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Chicken', '100 g', 'packets', 'Chicken Masala', 12, 6, 66, 78, 'SUP-01', true],
  ['Kitchen King Masala', 'Everest', 'Everest Food Products Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Kitchen King', '100 g', 'packets', 'Kitchen King', 9, 5, 68, 82, 'SUP-01', true],
  ['Pav Bhaji Masala', 'Everest', 'Everest Food Products Pvt Ltd', 'Spices & Masalas', 'Blended Masala', 'Pav Bhaji', '100 g', 'packets', 'Pav Bhaji Masala', 7, 5, 68, 82, 'SUP-01', true],
  ['Compounded Hing (Asafoetida)', 'MTR', 'Orkla India Pvt Ltd', 'Spices & Masalas', 'Hing', 'Powder', '50 g', 'jars', 'Inguva, Hing', 9, 5, 72, 86, 'SUP-01', true],
  ['Ginger Garlic Paste', 'Dabur', 'Dabur India Limited', 'Spices & Masalas', 'Cooking Pastes', 'Homemade Style', '200 g', 'pouches', 'Allam Vellulli Paste', 14, 8, 38, 46, 'SUP-01', true],

  // E. SUGAR AND DAILY ESSENTIALS
  ['Crystal Sugar', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Sugar & Daily Essentials', 'Sugar', 'Medium Grain', '1 kg', 'kg', 'Chakkera, Panchadara, Cheeni, చక్కెర', 12, 10, 42, 48, 'SUP-01', true],
  ['Organic Jaggery Powder', 'Tata Sampann', 'Tata Consumer Products Limited', 'Sugar & Daily Essentials', 'Jaggery', 'Natural', '500 g', 'packets', 'Bellam, Gud', 9, 5, 58, 70, 'SUP-01', true],
  ['Iodised Salt', 'Tata Salt', 'Tata Consumer Products Limited', 'Sugar & Daily Essentials', 'Salt', 'Vacuum Evaporated', '1 kg', 'packets', 'Uppu, Namak, ఉప్పు', 22, 12, 23, 28, 'SUP-01', true],
  ['Rock Salt (Sendha Namak)', 'Tata Salt', 'Tata Consumer Products Limited', 'Sugar & Daily Essentials', 'Rock Salt', 'Sendha Namak', '1 kg', 'packets', 'Saindhava Lavanam', 8, 5, 42, 52, 'SUP-01', true],
  ['Pure Honey', 'Dabur', 'Dabur India Limited', 'Sugar & Daily Essentials', 'Honey', 'Squeezy / Jar', '500 g', 'jars', 'Thene, Shahad', 7, 5, 195, 235, 'SUP-01', true],
  ['Seedless Tamarind', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Sugar & Daily Essentials', 'Tamarind', 'Seedless Slab', '500 g', 'packets', 'Chintapandu, Imli', 11, 6, 78, 95, 'SUP-01', true],
  ['Lijjat Papad (Udad)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Sugar & Daily Essentials', 'Papad', 'Jeera', '200 g', 'packets', 'Appadam, Papad', 12, 6, 56, 68, 'SUP-03', true],
  ['Mango Avakaya Pickle', 'MTR', 'Orkla India Pvt Ltd', 'Sugar & Daily Essentials', 'Pickles', 'Mango Pickle', '300 g', 'jars', 'Pachadi, Achar', 8, 5, 84, 100, 'SUP-01', true],
  ['Synthetic White Vinegar', 'Kissan', 'Hindustan Unilever Limited', 'Sugar & Daily Essentials', 'Vinegar', 'Culinary', '500 ml', 'bottles', 'Vinegar', 6, 4, 48, 58, 'SUP-03', true],
  ['Baking Soda & Powder', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Sugar & Daily Essentials', 'Baking', 'Cooking Soda', '100 g', 'packets', 'Vanta Soda', 15, 8, 18, 25, 'SUP-01', true],

  // F. DAIRY AND BREAKFAST PRODUCTS
  ['Taaza Toned Milk', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Milk', 'Toned UHT', '1 L', 'cartons', 'Paalu, Doodh', 16, 10, 66, 74, 'SUP-04', true],
  ['Full Cream Milk', 'Heritage', 'Heritage Foods Limited', 'Dairy & Breakfast', 'Milk', 'Full Cream Fresh', '500 ml', 'packets', 'Paalu, Heritage Milk', 20, 12, 30, 34, 'SUP-04', true],
  ['Fresh Milk', 'Arokya', 'Hatsun Agro Product Limited', 'Dairy & Breakfast', 'Milk', 'Full Cream', '500 ml', 'packets', 'Arokya Paalu', 18, 12, 30, 34, 'SUP-04', true],
  ['Fresh Curd (Dahi)', 'Heritage', 'Heritage Foods Limited', 'Dairy & Breakfast', 'Curd', 'Total Curd', '400 g', 'cups', 'Perugu, Dahi', 14, 10, 34, 40, 'SUP-04', true],
  ['Spiced Buttermilk (Chaas)', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Buttermilk', 'Masti Chaas', '200 ml', 'cartons', 'Majjiga, Chaas', 24, 12, 12, 15, 'SUP-04', true],
  ['Malai Fresh Paneer', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Paneer', 'Malai Paneer', '200 g', 'packets', 'Paneer', 10, 8, 78, 92, 'SUP-04', true],
  ['Processed Cheese Slices', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Cheese', '10 Slices', '200 g', 'packets', 'Cheese', 8, 5, 122, 142, 'SUP-04', true],
  ['Pasteurised Butter', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Butter', 'Salted Table Butter', '500 g', 'packs', 'Venna, Makhan, Amul Butter', 5, 6, 252, 285, 'SUP-04', true],
  ['Pasteurised Butter', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Butter', 'Salted Table Butter', '100 g', 'packs', 'Amul Butter', 14, 8, 52, 60, 'SUP-04', true],
  ['Fresh Cream', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Cream', '25% Milk Fat', '250 ml', 'cartons', 'Fresh Cream', 9, 5, 60, 70, 'SUP-04', true],
  ['Greek Yogurt', 'Mother Dairy', 'Mother Dairy Fruit & Vegetable Pvt Ltd', 'Dairy & Breakfast', 'Yogurt', 'Mango', '100 g', 'cups', 'Yogurt', 8, 5, 32, 38, 'SUP-04', true],
  ['Skimmed Milk Powder', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Milk Powder', 'Amulspray', '500 g', 'packs', 'Milk Powder', 6, 4, 210, 240, 'SUP-04', true],
  ['Kool Flavoured Milk', 'Amul', 'GCMMF (Amul)', 'Dairy & Breakfast', 'Flavoured Milk', 'Badam', '180 ml', 'bottles', 'Badam Milk', 18, 10, 22, 28, 'SUP-04', true],
  ['Rolled Oats', 'Saffola', 'Marico Limited', 'Dairy & Breakfast', 'Oats & Cereals', 'Classic Oats', '1 kg', 'packets', 'Oats', 7, 5, 172, 205, 'SUP-03', true],
  ['Corn Flakes Original', 'Nestlé', 'Nestlé India Limited', 'Dairy & Breakfast', 'Cereals', 'Original', '475 g', 'boxes', 'Cornflakes', 6, 4, 165, 195, 'SUP-03', true],
  ['Fruit & Nut Muesli', 'Saffola', 'Marico Limited', 'Dairy & Breakfast', 'Muesli', 'Crunchy', '400 g', 'boxes', 'Muesli', 5, 4, 210, 249, 'SUP-03', true],
  ['Creamy Peanut Butter', 'Saffola', 'Marico Limited', 'Dairy & Breakfast', 'Spreads', 'Unsweetened Creamy', '340 g', 'jars', 'Peanut Butter', 6, 4, 155, 185, 'SUP-03', true],
  ['Mixed Fruit Jam', 'Kissan', 'Hindustan Unilever Limited', 'Dairy & Breakfast', 'Jam', 'Mixed Fruit', '500 g', 'jars', 'Fruit Jam', 9, 5, 138, 165, 'SUP-03', true],
  ['Whole Wheat Bread', 'Britannia', 'Britannia Industries Limited', 'Dairy & Breakfast', 'Bread', '100% Whole Wheat', '400 g', 'loaves', 'Bread', 10, 8, 44, 52, 'SUP-04', true],
  ['Farm Fresh Eggs (6 Pack)', 'Fresh Farm Produce', 'Local Mandi Direct', 'Dairy & Breakfast', 'Eggs', 'White Eggs', '6 pcs', 'packs', 'Gudlu, Eggs', 14, 10, 40, 48, 'SUP-04', true],

  // G. BISCUITS AND BAKERY
  ['Parle-G Original Glucose', 'Parle', 'Parle Products Pvt Ltd', 'Biscuits & Bakery', 'Glucose Biscuits', 'Original Gluco', '250 g', 'packets', 'Parle-G, Biscuits', 30, 15, 22, 25, 'SUP-03', true],
  ['Good Day Butter Cookies', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Cookies', 'Butter', '200 g', 'packets', 'Good Day Butter', 18, 10, 34, 40, 'SUP-03', true],
  ['Good Day Cashew Cookies', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Cookies', 'Cashew', '200 g', 'packets', 'Good Day Cashew', 12, 8, 38, 45, 'SUP-03', true],
  ['Dark Fantasy Choco Fills', 'Sunfeast', 'ITC Limited', 'Biscuits & Bakery', 'Cream Biscuits', 'Choco Fills', '300 g', 'packs', 'Dark Fantasy', 10, 6, 125, 150, 'SUP-03', true],
  ['Marie Gold Biscuits', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Marie Biscuits', 'Original', '250 g', 'packets', 'Marie Biscuit', 20, 10, 30, 36, 'SUP-03', true],
  ['NutriChoice Digestive', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Digestive Biscuits', 'High Fibre', '200 g', 'packets', 'Digestive Biscuit', 11, 6, 42, 50, 'SUP-03', true],
  ['Monaco Salted Crackers', 'Parle', 'Parle Products Pvt Ltd', 'Biscuits & Bakery', 'Crackers', 'Classic Salted', '200 g', 'packets', 'Monaco', 16, 8, 26, 30, 'SUP-03', true],
  ['Gobbles Fruity Fun Cake', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Cakes', 'Fruit Cake', '140 g', 'packs', 'Britannia Cake', 12, 6, 34, 40, 'SUP-03', true],
  ['Toastea Milk Rusk', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Rusk', 'Milk Rusk', '273 g', 'packets', 'Toast, Rusk', 15, 8, 44, 52, 'SUP-03', true],
  ['Pav Buns (6 Pack)', 'Britannia', 'Britannia Industries Limited', 'Biscuits & Bakery', 'Buns', 'Soft Pav', '250 g', 'packets', 'Pav Bun', 8, 6, 30, 36, 'SUP-04', true],

  // H. SNACKS AND NAMKEEN
  ["Classic Salted Chips", "Lay's", 'PepsiCo India Holdings Pvt Ltd', 'Snacks & Namkeen', 'Chips', 'Classic Salted', '50 g', 'packets', 'Chips, Wafers', 24, 12, 17, 20, 'SUP-05', true],
  ["Magic Masala Chips", "Lay's", 'PepsiCo India Holdings Pvt Ltd', 'Snacks & Namkeen', 'Chips', 'India Magic Masala', '50 g', 'packets', 'Lays Blue', 28, 15, 17, 20, 'SUP-05', true],
  ['Simply Salted Potato Wafers', 'Balaji', 'Balaji Wafers Pvt Ltd', 'Snacks & Namkeen', 'Potato Wafers', 'Simply Salted', '135 g', 'packets', 'Balaji Wafers', 16, 8, 34, 40, 'SUP-05', true],
  ['Khatta Meetha Mixture', "Haldiram's", 'Haldiram Snacks Pvt Ltd', 'Snacks & Namkeen', 'Mixtures', 'Khatta Meetha', '200 g', 'packets', 'Mixture, Namkeen', 14, 8, 44, 52, 'SUP-05', true],
  ['Bikaneri Bhujia', 'Bikaji', 'Bikaji Foods International Ltd', 'Snacks & Namkeen', 'Bhujia', 'Tana Bana', '200 g', 'packets', 'Bhujia Sev', 12, 6, 48, 56, 'SUP-05', true],
  ['Aloo Bhujia', "Haldiram's", 'Haldiram Snacks Pvt Ltd', 'Snacks & Namkeen', 'Sev & Bhujia', 'Aloo Bhujia', '200 g', 'packets', 'Aloo Bhujia', 16, 8, 46, 54, 'SUP-05', true],
  ['South Indian Murukku', "Haldiram's", 'Haldiram Snacks Pvt Ltd', 'Snacks & Namkeen', 'Murukku', 'Crispy Chakli', '200 g', 'packets', 'Janthikalu, Murukku', 9, 5, 48, 58, 'SUP-05', true],
  ['Act II Classic Salted Popcorn', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Snacks & Namkeen', 'Popcorn', 'Butter / Salted', '70 g', 'packets', 'Popcorn', 14, 8, 25, 30, 'SUP-05', true],
  ['Salted Peanuts', "Haldiram's", 'Haldiram Snacks Pvt Ltd', 'Snacks & Namkeen', 'Roasted Nuts', 'Classic Salted', '200 g', 'packets', 'Palli, Moongphali', 12, 6, 48, 56, 'SUP-05', true],

  // I. CHOCOLATES AND CONFECTIONERY
  ['Dairy Milk Chocolate Bar', 'Cadbury', 'Mondelez India Foods Pvt Ltd', 'Chocolates & Confectionery', 'Chocolate Bars', 'Classic Milk', '50 g', 'bars', 'Dairy Milk', 22, 12, 42, 50, 'SUP-03', true],
  ['Dairy Milk Silk', 'Cadbury', 'Mondelez India Foods Pvt Ltd', 'Chocolates & Confectionery', 'Chocolate Bars', 'Silk Bubbly', '120 g', 'bars', 'Silk Chocolate', 10, 6, 155, 185, 'SUP-03', true],
  ['KitKat 4-Finger Wafer', 'Nestlé', 'Nestlé India Limited', 'Chocolates & Confectionery', 'Wafer Chocolates', 'Crisp Wafer', '38.5 g', 'bars', 'KitKat', 20, 10, 28, 35, 'SUP-03', true],
  ['5 Star Chocolate', 'Cadbury', 'Mondelez India Foods Pvt Ltd', 'Chocolates & Confectionery', 'Chocolate Bars', 'Caramel Nougat', '40 g', 'bars', '5 Star', 24, 12, 17, 20, 'SUP-03', true],
  ['Eclairs Toffee Pouch', 'Cadbury', 'Mondelez India Foods Pvt Ltd', 'Chocolates & Confectionery', 'Toffees', 'Choclairs Gold', '310 g', 'pouches', 'Toffee', 8, 5, 92, 110, 'SUP-03', true],
  ['Melody Chocolaty Candy', 'Parle', 'Parle Products Pvt Ltd', 'Chocolates & Confectionery', 'Candies', 'Chocolaty', '391 g', 'pouches', 'Melody', 10, 5, 86, 100, 'SUP-03', true],
  ['Munch Crisp Wafer', 'Nestlé', 'Nestlé India Limited', 'Chocolates & Confectionery', 'Wafers', 'Maha Munch', '32 g', 'bars', 'Munch', 26, 12, 17, 20, 'SUP-03', true],

  // J. BEVERAGES
  ['Packaged Drinking Water', 'Bisleri', 'Bisleri International Pvt Ltd', 'Beverages', 'Drinking Water', 'Mineral Water', '1 L', 'bottles', 'Water Bottle', 36, 20, 14, 20, 'SUP-05', true],
  ['Soft Drink', 'Coca-Cola', 'Hindustan Coca-Cola Beverages Pvt Ltd', 'Beverages', 'Soft Drinks', 'Original Taste', '750 ml', 'bottles', 'Coke', 18, 10, 34, 40, 'SUP-05', true],
  ['Soft Drink', 'Thums Up', 'Hindustan Coca-Cola Beverages Pvt Ltd', 'Beverages', 'Soft Drinks', 'Strong Fizz', '750 ml', 'bottles', 'Thums Up', 20, 12, 34, 40, 'SUP-05', true],
  ['Soft Drink', 'Sprite', 'Hindustan Coca-Cola Beverages Pvt Ltd', 'Beverages', 'Soft Drinks', 'Lemon-Lime', '750 ml', 'bottles', 'Sprite', 18, 10, 34, 40, 'SUP-05', true],
  ['Soft Drink', 'Fanta', 'Hindustan Coca-Cola Beverages Pvt Ltd', 'Beverages', 'Soft Drinks', 'Orange', '750 ml', 'bottles', 'Fanta', 14, 8, 34, 40, 'SUP-05', true],
  ['Soft Drink', 'Pepsi', 'Varun Beverages Limited', 'Beverages', 'Soft Drinks', 'Original', '750 ml', 'bottles', 'Pepsi', 16, 10, 34, 40, 'SUP-05', true],
  ['Real Fruit Power Mixed Fruit', 'Real', 'Dabur India Limited', 'Beverages', 'Fruit Juices', 'Mixed Fruit', '1 L', 'cartons', 'Real Juice', 10, 6, 102, 125, 'SUP-05', true],
  ['100% Orange Juice', 'Tropicana', 'Varun Beverages / PepsiCo India', 'Beverages', 'Fruit Juices', 'Orange', '1 L', 'cartons', 'Tropicana Juice', 8, 5, 118, 140, 'SUP-05', true],
  ['Natural Care Tea', 'Red Label', 'Hindustan Unilever Limited', 'Beverages', 'Tea', 'Natural Care', '500 g', 'packs', 'Chai Patti, Tea Powder', 12, 6, 265, 310, 'SUP-05', true],
  ['Classic Instant Coffee', 'Nestlé', 'Nestlé India Limited', 'Beverages', 'Coffee', 'Nescafé Classic', '100 g', 'jars', 'Coffee Powder', 9, 5, 290, 340, 'SUP-05', true],
  ['Bournvita Health Drink', 'Cadbury', 'Mondelez India Foods Pvt Ltd', 'Beverages', 'Health Beverages', 'Chocolate', '500 g', 'jars', 'Bournvita', 8, 5, 225, 265, 'SUP-05', true],
  ['Kissan Orange Squash', 'Kissan', 'Hindustan Unilever Limited', 'Beverages', 'Squashes & Syrups', 'Orange Squash', '750 ml', 'bottles', 'Squash', 6, 4, 120, 145, 'SUP-05', true],

  // K. INSTANT AND PACKAGED FOODS
  ['2-Minute Masala Noodles', 'Maggi', 'Nestlé India Limited', 'Instant & Packaged Foods', 'Instant Noodles', 'Masala', '70 g', 'packets', 'Maggi Noodles', 40, 20, 12, 14, 'SUP-03', true],
  ['2-Minute Masala Noodles (4 Pack)', 'Maggi', 'Nestlé India Limited', 'Instant & Packaged Foods', 'Instant Noodles', 'Family Pack', '280 g', 'packets', 'Maggi Family Pack', 16, 8, 48, 56, 'SUP-03', true],
  ['Yippee! Magic Masala Noodles', 'Sunfeast', 'ITC Limited', 'Instant & Packaged Foods', 'Instant Noodles', 'Magic Masala', '240 g', 'packets', 'Yippee Noodles', 14, 8, 44, 52, 'SUP-03', true],
  ['Yippee! Tricolor Pasta', 'Sunfeast', 'ITC Limited', 'Instant & Packaged Foods', 'Pasta', 'Masala', '65 g', 'packets', 'Pasta', 12, 6, 22, 28, 'SUP-03', true],
  ['Roasted Vermicelli (Sevai)', 'MTR', 'Orkla India Pvt Ltd', 'Instant & Packaged Foods', 'Vermicelli', 'Roasted', '400 g', 'packets', 'Semiya, Vermicelli', 15, 8, 46, 55, 'SUP-03', true],
  ['Classic Thick Tomato Soup', 'Knorr', 'Hindustan Unilever Limited', 'Instant & Packaged Foods', 'Instant Soups', 'Thick Tomato', '53 g', 'packets', 'Knorr Soup', 12, 6, 48, 58, 'SUP-03', true],
  ['Gulab Jamun Mix', 'Gits', 'Gits Food Products Pvt Ltd', 'Instant & Packaged Foods', 'Ready-to-Cook', 'Gulab Jamun', '200 g', 'packs', 'Gits Mix', 10, 5, 108, 125, 'SUP-03', true],
  ['Rava Idli Mix', 'MTR', 'Orkla India Pvt Ltd', 'Instant & Packaged Foods', 'Ready-to-Cook', 'Breakfast Mix', '500 g', 'packs', 'Idli Mix', 9, 5, 118, 140, 'SUP-03', true],
  ['Fresh Tomato Ketchup', 'Kissan', 'Hindustan Unilever Limited', 'Instant & Packaged Foods', 'Sauces & Ketchup', 'Fresh Tomato', '950 g', 'bottles', 'Ketchup, Sauce', 10, 6, 118, 140, 'SUP-03', true],
  ['Rich Tomato Ketchup', 'Maggi', 'Nestlé India Limited', 'Instant & Packaged Foods', 'Sauces & Ketchup', 'Rich Tomato', '500 g', 'bottles', 'Maggi Sauce', 11, 6, 84, 100, 'SUP-03', true],
  ['Veg Mayonnaise', 'Kissan', 'Hindustan Unilever Limited', 'Instant & Packaged Foods', 'Mayonnaise & Spreads', 'Classic Veg', '250 g', 'pouches', 'Mayonnaise', 7, 5, 68, 82, 'SUP-03', true],

  // L. FRUITS AND VEGETABLES
  ['Red Onions', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Vegetables', 'Nashik Red', '1 kg', 'kg', 'Ullipayalu, Pyaz', 25, 15, 32, 42, 'SUP-04', true],
  ['Fresh Potatoes', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Vegetables', 'Agra Table', '1 kg', 'kg', 'Bangaladumpa, Aloo', 28, 15, 26, 35, 'SUP-04', true],
  ['Desi Tomatoes', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Vegetables', 'Farm Fresh', '1 kg', 'kg', 'Tomato', 14, 12, 30, 40, 'SUP-04', true],
  ['Green Chillies', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Vegetables', 'Spicy Guntur', '250 g', 'packets', 'Pachimirchi, Hari Mirch', 10, 6, 16, 24, 'SUP-04', true],
  ['Fresh Ginger', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Vegetables', 'Washed', '250 g', 'packets', 'Allam, Adrak', 9, 5, 28, 38, 'SUP-04', true],
  ['Garlic Bulbs', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Vegetables', 'Dry Garlic', '250 g', 'packets', 'Vellulli, Lahsun', 10, 5, 45, 58, 'SUP-04', true],
  ['Spinach (Palak) Bunch', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Leafy Vegetables', 'Fresh Bunch', '1 bunch', 'pcs', 'Palakura, Palak', 12, 8, 12, 20, 'SUP-04', true],
  ['Shimla Apples', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Fruits', 'Royal Gala', '1 kg', 'kg', 'Apple, Seb', 8, 5, 145, 180, 'SUP-04', true],
  ['Yelakki Bananas', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Fruits', 'Small Sweet', '1 dozen', 'pcs', 'Aratipandu, Kela', 10, 6, 52, 68, 'SUP-04', true],
  ['Nagpur Oranges', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Fruits', 'Sweet Citrus', '1 kg', 'kg', 'Kamala, Santra', 7, 5, 68, 88, 'SUP-04', true],
  ['Seedless Green Grapes', 'Fresh Farm Produce', 'Local Mandi Direct', 'Fruits & Vegetables', 'Fruits', 'Thompson', '500 g', 'boxes', 'Draksha, Angoor', 6, 4, 58, 75, 'SUP-04', true],

  // M. PERSONAL CARE
  ['Cream Beauty Bathing Bar', 'Dove', 'Hindustan Unilever Limited', 'Personal Care', 'Bath Soaps', 'Original', '100 g', 'pcs', 'Dove Soap', 18, 10, 54, 65, 'SUP-06', false],
  ['Soft Touch Bath Soap', 'Lux', 'Hindustan Unilever Limited', 'Personal Care', 'Bath Soaps', 'French Rose', '100 g', 'pcs', 'Lux Soap', 24, 12, 32, 38, 'SUP-06', false],
  ['Total 10 Germ Protection Soap', 'Lifebuoy', 'Hindustan Unilever Limited', 'Personal Care', 'Bath Soaps', 'Total 10', '125 g', 'pcs', 'Lifebuoy Soap', 28, 12, 32, 38, 'SUP-06', false],
  ['Strong & Long Shampoo', 'Clinic Plus', 'Hindustan Unilever Limited', 'Personal Care', 'Shampoos', 'Milk Protein', '340 ml', 'bottles', 'Clinic Plus', 11, 6, 178, 210, 'SUP-06', false],
  ['Stunning Black Shine Shampoo', 'Sunsilk', 'Hindustan Unilever Limited', 'Personal Care', 'Shampoos', 'Black Shine', '340 ml', 'bottles', 'Sunsilk', 9, 5, 215, 255, 'SUP-06', false],
  ['Cool Menthol Shampoo', 'Head & Shoulders', 'Procter & Gamble Hygiene & Health Care Ltd', 'Personal Care', 'Shampoos', 'Anti-Dandruff', '340 ml', 'bottles', 'Head & Shoulders', 8, 5, 285, 340, 'SUP-06', false],
  ['Amla Hair Oil', 'Dabur', 'Dabur India Limited', 'Personal Care', 'Hair Oils', 'Amla', '275 ml', 'bottles', 'Dabur Amla', 12, 6, 122, 145, 'SUP-06', false],
  ['Strong Teeth Toothpaste', 'Colgate', 'Colgate-Palmolive (India) Ltd', 'Personal Care', 'Toothpaste', 'Cavity Protection', '200 g', 'tubes', 'Colgate Paste', 20, 10, 98, 118, 'SUP-06', false],
  ['Deep Action Red Gel Toothpaste', 'Closeup', 'Hindustan Unilever Limited', 'Personal Care', 'Toothpaste', 'Everfresh Red Hot', '150 g', 'tubes', 'Closeup Paste', 14, 8, 86, 105, 'SUP-06', false],
  ['ZigZag Soft Toothbrush', 'Colgate', 'Colgate-Palmolive (India) Ltd', 'Personal Care', 'Toothbrushes', 'Soft', '1 pc', 'pcs', 'Brush', 24, 12, 24, 32, 'SUP-06', false],
  ['Purifying Neem Face Wash', 'Himalaya', 'Himalaya Wellness Company', 'Personal Care', 'Face Wash', 'Neem', '150 ml', 'tubes', 'Himalaya Facewash', 10, 6, 158, 190, 'SUP-06', false],
  ['Nourishing Body Lotion', 'Nivea', 'Nivea India Pvt Ltd', 'Personal Care', 'Body Lotion', 'Almond Oil', '400 ml', 'bottles', 'Nivea Lotion', 6, 4, 315, 375, 'SUP-06', false],
  ['Original Antiseptic Liquid', 'Dettol', 'Reckitt Benckiser (India) Pvt Ltd', 'Personal Care', 'Antiseptic', 'Original', '250 ml', 'bottles', 'Dettol', 12, 6, 118, 140, 'SUP-06', false],
  ['Cinthol Cool Deodorant', 'Godrej', 'Godrej Consumer Products Ltd', 'Personal Care', 'Deodorants', 'Cool Deo Spray', '150 ml', 'cans', 'Cinthol Deo', 9, 5, 165, 199, 'SUP-06', false],

  // N. HOME CARE AND CLEANING
  ['Easy Wash Detergent Powder', 'Surf Excel', 'Hindustan Unilever Limited', 'Home Care & Cleaning', 'Washing Powders', 'Easy Wash', '1 kg', 'packets', 'Surf Excel Powder', 14, 8, 124, 145, 'SUP-06', false],
  ['Matic Top Load Liquid Detergent', 'Surf Excel', 'Hindustan Unilever Limited', 'Home Care & Cleaning', 'Liquid Detergents', 'Top Load Matic', '1 L', 'bottles', 'Surf Excel Liquid', 8, 6, 210, 245, 'SUP-06', false],
  ['Matic Front Load Liquid Detergent', 'Surf Excel', 'Hindustan Unilever Limited', 'Home Care & Cleaning', 'Liquid Detergents', 'Front Load Matic', '1 L', 'bottles', 'Surf Excel Front Load', 6, 5, 220, 260, 'SUP-06', false],
  ['Refresh Detergent Bar', 'Rin', 'Hindustan Unilever Limited', 'Home Care & Cleaning', 'Detergent Bars', '250 g Bar', '250 g', 'pcs', 'Rin Soap', 25, 12, 18, 22, 'SUP-06', false],
  ['Dishwash Lemon Bar', 'Vim', 'Hindustan Unilever Limited', 'Home Care & Cleaning', 'Dishwashing Bars', 'Lemon', '300 g', 'pcs', 'Vim Bar', 22, 12, 24, 30, 'SUP-06', false],
  ['Dishwash Gel Lemon', 'Vim', 'Hindustan Unilever Limited', 'Home Care & Cleaning', 'Dishwashing Liquids', 'Lemon Gel', '500 ml', 'bottles', 'Vim Liquid', 14, 8, 96, 115, 'SUP-06', false],
  ['Disinfectant Surface & Floor Cleaner', 'Lizol', 'Reckitt Benckiser (India) Pvt Ltd', 'Home Care & Cleaning', 'Floor Cleaners', 'Citrus', '1 L', 'bottles', 'Lizol', 10, 6, 182, 215, 'SUP-06', false],
  ['Power Plus Toilet Cleaner', 'Harpic', 'Reckitt Benckiser (India) Pvt Ltd', 'Home Care & Cleaning', 'Toilet Cleaners', 'Original Blue', '1 L', 'bottles', 'Harpic', 11, 6, 175, 208, 'SUP-06', false],
  ['Good Knight Gold Flash Liquid', 'Godrej', 'Godrej Consumer Products Ltd', 'Home Care & Cleaning', 'Repellents', 'Refill', '45 ml', 'bottles', 'Mosquito Refill', 15, 8, 68, 82, 'SUP-06', false],
  ['Medium Garbage Bags (30 Pack)', 'Cello', 'Cello World Limited', 'Home Care & Cleaning', 'Garbage Bags', 'Biodegradable Black', '30 pcs', 'rolls', 'Dustbin Bags', 12, 6, 75, 95, 'SUP-06', false],

  // O. HOUSEHOLD AND GENERAL ITEMS
  ['Soft Facial Tissue Box', 'Cello', 'Cello World Limited', 'Household & General', 'Tissue Paper', '2-Ply 100 Pulls', '100 pulls', 'boxes', 'Tissue', 10, 5, 65, 85, 'SUP-06', false],
  ['Kitchen Paper Towels', 'Cello', 'Cello World Limited', 'Household & General', 'Paper Towels', '2-Roll Pack', '2 rolls', 'packs', 'Kitchen Roll', 8, 4, 110, 135, 'SUP-06', false],
  ['Aluminium Foil Roll', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Household & General', 'Foil', '9 Metre', '9 m', 'rolls', 'Food Foil', 14, 6, 52, 68, 'SUP-06', false],
  ['Checkers Airtight Container Set', 'Cello', 'Cello World Limited', 'Household & General', 'Storage Containers', '1000 ml', '1 pc', 'pcs', 'Plastic Dabba', 10, 4, 95, 125, 'SUP-06', false],
  ['Disposable Paper Plates (25 Pack)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Household & General', 'Disposable Plates', '9-inch Eco', '25 pcs', 'packs', 'Paper Plates', 16, 8, 38, 50, 'SUP-06', false],
  ['Disposable Tea Cups (50 Pack)', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Household & General', 'Cups', '150 ml Paper', '50 pcs', 'packs', 'Paper Cups', 18, 10, 32, 45, 'SUP-06', false],
  ['Chhota Power AA Batteries (4 Pack)', 'Duracell', 'Duracell India', 'Household & General', 'Batteries', 'Alkaline AA', '4 pcs', 'packs', 'Cell, Battery', 12, 6, 125, 155, 'SUP-06', false],
  ['Steel Scrubber Pad', 'Sri Kirana Loose', 'Shop Bulk Packaging', 'Home Care & Cleaning', 'Scrubbers', 'Stainless Steel', '1 pc', 'pcs', 'Scrubber', 20, 10, 14, 20, 'SUP-06', false],
  ['Pure Cow Ghee', 'Nandini', 'Karnataka Milk Federation (KMF)', 'Cooking Oils & Ghee', 'Ghee', 'Pure Cow Ghee', '500 ml', 'jars', 'Nandini Neyyi', 6, 4, 305, 345, 'SUP-04', true],
  ['Pure Cow Ghee', 'Mother Dairy', 'Mother Dairy Fruit & Vegetable Pvt Ltd', 'Cooking Oils & Ghee', 'Ghee', 'Pure Ghee', '1 L', 'cartons', 'Mother Dairy Ghee', 5, 4, 590, 655, 'SUP-04', true],
  ['Aloo Bhujia', 'Bikaji', 'Bikaji Foods International Ltd', 'Snacks & Namkeen', 'Bhujia', 'Aloo Bhujia', '400 g', 'packets', 'Bikaji Bhujia', 10, 6, 88, 105, 'SUP-05', true],
  ['Masala Munch', 'Kurkure', 'PepsiCo India Holdings Pvt Ltd', 'Snacks & Namkeen', 'Extruded Snacks', 'Masala Munch', '75 g', 'packets', 'Kurkure', 26, 12, 17, 20, 'SUP-05', true],
  ['Mad Angles Achaari Masti', 'Bingo!', 'ITC Limited', 'Snacks & Namkeen', 'Extruded Snacks', 'Achaari Masti', '66 g', 'packets', 'Bingo Chips', 18, 10, 17, 20, 'SUP-05', true],
  ['Original Vanilla Creme', 'Oreo', 'Mondelez India Foods Pvt Ltd', 'Biscuits & Bakery', 'Cream Biscuits', 'Original Vanilla', '120 g', 'packets', 'Oreo Biscuit', 16, 8, 30, 35, 'SUP-03', true],
  ['Classic Malt Health Drink', 'Horlicks', 'Hindustan Unilever Limited', 'Beverages', 'Health Beverages', 'Classic Malt', '500 g', 'jars', 'Horlicks', 9, 5, 235, 275, 'SUP-05', true],
  ['Rich Taste Tea', 'Taj Mahal', 'Hindustan Unilever Limited', 'Beverages', 'Tea', 'Brooke Bond Taj Mahal', '500 g', 'boxes', 'Taj Mahal Chai', 8, 5, 330, 385, 'SUP-05', true],
  ['Instant Coffee', 'Bru', 'Hindustan Unilever Limited', 'Beverages', 'Coffee', 'Roast & Ground', '100 g', 'jars', 'Bru Coffee', 10, 5, 215, 255, 'SUP-05', true],
  ['Matic Top Load Detergent', 'Ariel', 'Procter & Gamble Home Products', 'Home Care & Cleaning', 'Washing Powders', 'Matic Top Load', '2 kg', 'packets', 'Ariel Powder', 7, 5, 395, 460, 'SUP-06', false],
  ['Plus Jasmine & Rose Detergent', 'Tide', 'Procter & Gamble Home Products', 'Home Care & Cleaning', 'Washing Powders', 'Jasmine & Rose', '1 kg', 'packets', 'Tide Powder', 15, 8, 112, 132, 'SUP-06', false],
  ['Lime Dishwash Liquid', 'Pril', 'Henkel Anand India Pvt Ltd', 'Home Care & Cleaning', 'Dishwashing Liquids', 'Active Lime', '750 ml', 'bottles', 'Pril Liquid', 9, 5, 148, 175, 'SUP-06', false],
  ['Scrub Sponge Heavy Duty', 'Scotch-Brite', '3M India Limited', 'Home Care & Cleaning', 'Scrubbers', 'Heavy Duty 3-Pack', '3 pcs', 'packs', 'Scotch Brite', 14, 6, 82, 98, 'SUP-06', false],
  ['Thermosteel Flask', 'Milton', 'Hamilton Housewares Pvt Ltd', 'Household & General', 'Kitchen Utensils', 'Duo DLX', '1000 ml', 'pcs', 'Milton Bottle', 5, 3, 780, 920, 'SUP-06', false],
  ['Dairy Whitener', 'Nestlé', 'Nestlé India Limited', 'Dairy & Breakfast', 'Milk Powder', 'Everyday', '400 g', 'pouches', 'Everyday Milk Powder', 8, 5, 215, 248, 'SUP-04', true],
  ['Chyawanprash', 'Dabur', 'Dabur India Limited', 'Sugar & Daily Essentials', 'Health & Honey', 'Awaleha', '500 g', 'jars', 'Chyawanprash', 6, 4, 195, 230, 'SUP-03', true],
];

export const SEED_PRODUCTS: SeedProduct[] = RAW_PRODUCTS.map((t, idx) => {
  const [
    name,
    brand,
    manufacturer,
    category,
    subcategory,
    variant,
    packSize,
    unit,
    localNames,
    quantity,
    minStock,
    purchasePrice,
    sellingPrice,
    supplierId,
    isFood,
    altSupplierId,
  ] = t;

  return {
    sku: `VV-SKU-${String(idx + 1).padStart(4, '0')}`,
    name,
    brand,
    manufacturer,
    category,
    subcategory,
    variant,
    packSize,
    unit,
    localNames,
    quantity,
    minStock,
    maxStock: Math.max(40, minStock * 5),
    reorderQty: Math.max(10, minStock * 2),
    purchasePrice,
    sellingPrice,
    supplierId,
    altSupplierId,
    isFood,
  };
});
