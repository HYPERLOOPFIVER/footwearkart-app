import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

export type AppLanguage = 'en' | 'hi';
type LanguageValue = { language: AppLanguage; setLanguage: (language: AppLanguage) => void; translate: (value: string) => string };
const STORAGE_KEY = 'footwearkart.language.v1';
const LanguageContext = createContext<LanguageValue | null>(null);

const hindi: Record<string, string> = Object.assign(
  {},
  { 'Home': 'होम', 'Discover': 'खोजें', 'Cart': 'कार्ट', 'Account': 'खाता', 'Search': 'खोजें', },
  { 'Language / भाषा': 'भाषा', },
  { 'Browse categories': 'श्रेणियाँ देखें', 'SHOP THE RANGE': 'श्रेणी चुनें', 'Picked for you': 'आपके लिए चुने गए', },
  { 'High margin products': 'अधिक मार्जिन वाले उत्पाद', 'Hot selling': 'सबसे ज़्यादा बिकने वाले', },
  { 'Trending with retailers': 'रिटेलरों में लोकप्रिय', 'See all': 'सभी देखें', 'Loading live bestsellers…': 'लोकप्रिय उत्पाद लोड हो रहे हैं…', },
  { 'Your account': 'आपका खाता', 'Retailer account': 'रिटेलर खाता', 'YOUR RETAIL BUSINESS': 'आपका रिटेल व्यवसाय', },
  { 'Footwear categories': 'फुटवेयर श्रेणियाँ', 'Customer price range': 'ग्राहक मूल्य सीमा', 'Not set': 'सेट नहीं है', },
  { 'Orders': 'ऑर्डर', 'REWARDS': 'रिवॉर्ड', 'Rewards': 'रिवॉर्ड', 'SAVED': 'सेव किए गए', 'Saved': 'सेव किए गए', },
  { 'Sign out': 'साइन आउट', 'Edit': 'बदलें', 'Save changes': 'बदलाव सेव करें', 'Cancel': 'रद्द करें', },
  { 'Create account': 'खाता बनाएँ', 'Sign in': 'साइन इन', 'What do you deal in?': 'आप किसका कारोबार करते हैं?', },
  { 'Choose what you stock so we can shape your first picks.': 'आप कौन से उत्पाद रखते हैं, चुनें ताकि हम आपके लिए सही उत्पाद दिखा सकें।', },
  { 'Typical customer price range': 'ग्राहक के लिए सामान्य मूल्य सीमा', 'Tell us about your store.': 'अपने स्टोर के बारे में बताएँ।', },
  { 'Your name': 'आपका नाम', 'Business name': 'व्यवसाय का नाम', 'City or district': 'शहर या ज़िला', },
  { 'Secure your account': 'अपना खाता सुरक्षित करें', 'Mobile number': 'मोबाइल नंबर', 'Choose a set': 'सेट चुनें', },
  { 'Order details': 'ऑर्डर की जानकारी', 'Quantity': 'मात्रा', 'About this style': 'इस डिज़ाइन के बारे में', },
  { 'You may also like': 'आपको यह भी पसंद आ सकता है', 'View cart': 'कार्ट देखें', 'Continue to cart': 'कार्ट पर जाएँ', },
  { 'Browse the range': 'श्रेणियाँ देखें', 'SHOP THE COLLECTION': 'कलेक्शन देखें', 'RETAILER BESTSELLERS': 'रिटेलरों के पसंदीदा', },
  { 'The pairs retailers are ordering most': 'रिटेलर जिन जोड़ियों को सबसे ज़्यादा ऑर्डर कर रहे हैं', },
  { 'Hot selling': 'सबसे ज़्यादा बिकने वाले', 'High margin products': 'अधिक मार्जिन वाले उत्पाद', },
  { 'Retail margin potential as a share of M.R.P.': 'एम.आर.पी. के अनुसार रिटेल मार्जिन', },
  { 'You may also like': 'आपको यह भी पसंद आ सकता है', 'Order quantity': 'ऑर्डर की मात्रा', },
  { 'Price unavailable': 'कीमत उपलब्ध नहीं है', 'Choose a set': 'सेट चुनें', 'Sizes included in one set · 6 pairs': 'एक सेट में शामिल साइज़ · 6 जोड़ियाँ', },
  { 'Sizes included in each set · 6 pairs': 'हर सेट में शामिल साइज़ · 6 जोड़ियाँ', 'Loading style details…': 'उत्पाद की जानकारी लोड हो रही है…', },
  { 'Style details could not load': 'उत्पाद की जानकारी लोड नहीं हो सकी', 'Go back': 'वापस जाएँ', 'Back to category': 'श्रेणी पर वापस जाएँ', },
  { 'Catalog unavailable': 'कैटलॉग उपलब्ध नहीं है', 'The next collection is on its way.': 'अगला कलेक्शन जल्द आ रहा है।', },
  { 'No loaded styles match those filters.': 'इन फ़िल्टर में कोई उत्पाद नहीं मिला।', 'Clear filters': 'फ़िल्टर हटाएँ', },
  { 'All styles': 'सभी उत्पाद', 'Popular': 'लोकप्रिय', 'Clear': 'हटाएँ', 'FAST MOVING': 'तेज़ी से बिक रहा', },
  { 'About this style': 'इस डिज़ाइन के बारे में', 'Order details': 'ऑर्डर की जानकारी', },
  { 'Add to cart': 'कार्ट में जोड़ें', 'Sign in or create account': 'साइन इन करें या खाता बनाएँ', },
  { 'Your shortlist is ready': 'आपकी पसंदीदा सूची तैयार है', 'Remove': 'हटाएँ', },
  { 'Profile unavailable': 'प्रोफ़ाइल उपलब्ध नहीं है', 'Loading your retailer account…': 'आपका रिटेलर खाता लोड हो रहा है…', },
  { 'Loading your orders…': 'आपके ऑर्डर लोड हो रहे हैं…', 'Loading your saved styles…': 'आपके सेव उत्पाद लोड हो रहे हैं…', },
  { 'By continuing, you agree to our ': 'आगे बढ़कर आप हमारी ', 'Terms of Service': 'सेवा शर्तों', 'Privacy Policy': 'गोपनीयता नीति', },
  { ' and ': ' और ', 'Done': 'हो गया', 'Save style': 'सेव करें', 'Saved': 'सेव किया गया', },
  { 'CLOSEST CART OFFER': 'कार्ट के सबसे नज़दीकी ऑफ़र', 'A gift is within reach': 'उपहार पाने का मौका नज़दीक है', },
  { 'Styles picked for your cart': 'आपके कार्ट के लिए चुने गए उत्पाद', 'Explore the catalog': 'कैटलॉग देखें', },
  { 'Recipient name': 'प्राप्तकर्ता का नाम', 'Name receiving the order': 'ऑर्डर लेने वाले का नाम', },
  { '10-digit phone number': '10 अंकों का फ़ोन नंबर', 'Nearby landmark': 'नज़दीकी पहचान की जगह', },
  { 'Nearby market, shop or landmark': 'नज़दीकी बाज़ार, दुकान या पहचान की जगह', },
  { 'Full delivery address': 'पूरा डिलीवरी पता', 'Payment method': 'भुगतान का तरीका', 'Place order': 'ऑर्डर करें', },
  { 'Phone number': 'फ़ोन नंबर', 'Minimum order': 'न्यूनतम ऑर्डर', 'Checkout': 'चेकआउट', },
  { 'Sign out': 'साइन आउट', 'Your retailer details are up to date.': 'आपके रिटेलर विवरण अपडेट हैं।', },
  { 'Retailer account': 'रिटेलर खाता', 'Your account': 'आपका खाता', 'Edit': 'बदलें', 'Save changes': 'बदलाव सेव करें', },
  { 'Cancel': 'रद्द करें', 'Create account': 'खाता बनाएँ', 'Sign in': 'साइन इन', },
  { 'Delivery': 'डिलीवरी', 'Recipient name': 'प्राप्तकर्ता का नाम', 'Delivery phone': 'डिलीवरी फ़ोन', },
  { 'Full delivery address': 'पूरा डिलीवरी पता', 'Nearby landmark': 'नज़दीकी पहचान की जगह', },
  { 'Explore the catalog': 'कैटलॉग देखें', 'Styles could not finish loading': 'उत्पाद लोड नहीं हो पाए', },
  { 'This style is unavailable': 'यह उत्पाद उपलब्ध नहीं है', 'Try again': 'फिर कोशिश करें', 'Back': 'वापस', },
  { 'Earn up to': 'कमाएँ अधिकतम', 'FESTIVAL OF LIGHTS SALE IS LIVE': 'रोशनी का त्योहार सेल शुरू है', },
  { 'GET UP TO 52% MARGIN AND GIFTS': '52% तक मार्जिन और उपहार पाएँ', 'SALE STARTS 30TH OCTOBER': 'सेल 30 अक्टूबर से शुरू', },
  { 'FESTIVAL OF': 'रोशनी का', 'LIGHTS': 'त्योहार', 'CHHATH PUJA  ·  DIWALI': 'छठ पूजा  ·  दिवाली', },
  { 'SALE STARTS IN': 'सेल शुरू होने में', 'DAYS': 'दिन', 'HRS': 'घंटे', 'MIN': 'मिनट', 'SEC': 'सेकंड', },
  {
    'FOOTWEAR FOR RETAILERS.': 'रिटेलरों के लिए फुटवेयर।', 'BASED ON YOUR FOOTWEAR CATEGORIES': 'आपकी फुटवेयर श्रेणियों के आधार पर',
    'SELECTED FOR RETAILERS': 'रिटेलरों के लिए चुने गए', 'FAST MOVING · HIGH DEMAND': 'तेज़ बिक्री · अधिक मांग',
    'Ranked from live bestseller and demand signals.': 'लोकप्रियता और मांग के आधार पर क्रमबद्ध।',
    'Made for independent retailers.': 'स्वतंत्र रिटेलरों के लिए बनाया गया।',
    'Browse every page without an account. Sign in only when you’re ready to save styles or place an order.': 'बिना खाता बनाए पूरा कैटलॉग देखें। उत्पाद सेव करने या ऑर्डर देने के लिए साइन इन करें।',
    'Your retailer account': 'आपका रिटेलर खाता', 'YOUR RETAIL BUSINESS': 'आपका रिटेल व्यवसाय',
    'Retailer favourites': 'रिटेलरों के पसंदीदा', 'MOST ORDERED': 'सबसे ज़्यादा ऑर्डर', 'TOP SELLER': 'लोकप्रिय उत्पाद',
    'Home': 'होम', 'Discover': 'खोजें', 'Cart': 'कार्ट', 'Account': 'खाता',
    'All': 'सभी', 'Hawai Slippers': 'हवाई चप्पल', 'Slippers': 'चप्पल', 'Sneakers': 'स्नीकर',
    'Running Shoes': 'रनिंग शूज़', 'Sandals': 'सैंडल', 'Sports Shoes': 'स्पोर्ट्स शूज़',
    'School Shoes': 'स्कूल शूज़', 'Formal Shoes': 'फॉर्मल शूज़', 'Loose Products': 'ढीले उत्पाद', 'EVA Footwear': 'ईवीए फुटवेयर',
    'Add a PIN to see expected delivery': 'डिलीवरी का अनुमान देखने के लिए PIN जोड़ें',
    'Enter your store PIN during setup to see the delivery estimate.': 'डिलीवरी का अनुमान देखने के लिए सेटअप में अपनी दुकान का PIN दर्ज करें।',
    'Estimated for your saved delivery area.': 'आपके सेव किए गए डिलीवरी क्षेत्र के लिए अनुमानित समय।',
    'Estimated for your delivery address.': 'आपके डिलीवरी पते के लिए अनुमानित समय।',
    'Add a delivery PIN to see expected delivery': 'डिलीवरी का अनुमान देखने के लिए PIN जोड़ें',
    'Enter a valid PIN to see expected delivery': 'डिलीवरी का अनुमान देखने के लिए सही PIN दर्ज करें',
    'Add your delivery PIN to see the expected delivery window.': 'डिलीवरी का अनुमान देखने के लिए अपना PIN जोड़ें।',
    'What do you deal in?': 'आप किसका कारोबार करते हैं?', 'Choose what you stock so we can shape your first picks.': 'आप कौन से उत्पाद रखते हैं, चुनें ताकि हम आपके लिए सही उत्पाद दिखा सकें।',
    'Tell us about your store.': 'अपने स्टोर के बारे में बताएँ।', 'We use these details for your retailer profile and delivery options.': 'ये जानकारी आपके रिटेलर प्रोफ़ाइल और डिलीवरी के लिए इस्तेमाल होगी।',
    'Secure your account': 'अपना खाता सुरक्षित करें', 'Verify your WhatsApp number to save your retailer profile and place orders.': 'प्रोफ़ाइल सेव करने और ऑर्डर देने के लिए अपना WhatsApp नंबर सत्यापित करें।',
    'Buy better for your store.': 'अपने स्टोर के लिए बेहतर खरीदें।', 'Welcome back.': 'वापसी पर स्वागत है।',
    'Save your shortlist, manage orders and keep your store details in one place.': 'अपनी पसंद सेव करें, ऑर्डर संभालें और स्टोर की जानकारी एक जगह रखें।',
    'Sign in to pick up where your store left off.': 'अपने स्टोर के साथ आगे बढ़ने के लिए साइन इन करें।',
    'Minimum order ·': 'न्यूनतम ऑर्डर ·', 'Wholesale': 'थोक', 'per pair': 'प्रति जोड़ी', 'set': 'सेट', 'sets': 'सेट', 'pairs': 'जोड़ियाँ',
    'See all': 'सभी देखें', 'Browse categories': 'श्रेणियाँ देखें', 'Trending with retailers': 'रिटेलरों में लोकप्रिय',
    'SHOP THE RANGE': 'श्रेणी चुनें', 'SHOP THE COLLECTION': 'कलेक्शन देखें', 'RETAILER BESTSELLERS': 'रिटेलरों के पसंदीदा',
    'Category': 'श्रेणी', 'Hot selling': 'सबसे ज़्यादा बिकने वाले', 'High margin products': 'अधिक मार्जिन वाले उत्पाद',
    'Style': 'उत्पाद', 'STYLE DETAILS': 'उत्पाद की जानकारी', 'WHOLESALE RATE / PAIR': 'थोक दर / जोड़ी', 'M.R.P.': 'अधिकतम खुदरा मूल्य',
    'Order quantity': 'ऑर्डर की मात्रा', 'Add': 'जोड़ें', 'Save style': 'सेव करें', 'Saved': 'सेव किया गया',
    'Minimum': 'न्यूनतम', 'Delivery': 'डिलीवरी', 'Payment': 'भुगतान', 'Add promo code': 'प्रोमो कोड जोड़ें',
    'Search styles, brands, categories': 'उत्पाद, ब्रांड या श्रेणी खोजें', 'Saved styles': 'सेव किए गए उत्पाद',
    'Fast moving': 'तेज़ी से बिक रहा', 'Retailer favourite': 'रिटेलरों की पसंद',
    'Loading more styles…': 'और उत्पाद लोड हो रहे हैं…', 'Loading all styles…': 'सभी उत्पाद लोड हो रहे हैं…',
    'Add one set': 'एक सेट जोड़ें', 'Remove one set': 'एक सेट हटाएँ', 'Choose a set': 'सेट चुनें',
    'Your cart is empty': 'आपका कार्ट खाली है', 'Browse the live wholesale catalog, choose a set and build your next order.': 'थोक कैटलॉग देखें, सेट चुनें और अपना अगला ऑर्डर बनाएँ।',
    'Sign in to use your saved retailer details and place this order.': 'सेव की गई रिटेलर जानकारी और ऑर्डर के लिए साइन इन करें।',
    'Sign in or create account': 'साइन इन करें या खाता बनाएँ', 'Continue to cart': 'कार्ट पर जाएँ',
    'Your orders will appear here': 'आपके ऑर्डर यहाँ दिखेंगे', 'Your retailer details are up to date.': 'आपके रिटेलर विवरण अपडेट हैं।',
    'Export / share PDF bill': 'PDF बिल डाउनलोड / साझा करें', 'Preparing PDF…': 'PDF तैयार हो रहा है…',
    'Payment receipt': 'भुगतान रसीद', 'Upload receipt': 'रसीद अपलोड करें', 'Order placed': 'ऑर्डर दर्ज हुआ',
    'Festival of Lights': 'रोशनी का त्योहार', 'The celebration is on': 'उत्सव शुरू है',
  },
  {
    'Back': 'वापस', 'Home': 'होम', 'Go back': 'वापस जाएँ', 'Back to Home': 'होम पर जाएँ',
    'STEP': 'चरण', 'OF': 'में से', 'STEP 1 OF 3': 'चरण 1 / 3', 'STEP 2 OF 3': 'चरण 2 / 3', 'STEP 3 OF 3': 'चरण 3 / 3',
    'Choose the categories you plan to stock.': 'वे श्रेणियाँ चुनें जिन्हें आप अपने स्टोर में रखना चाहते हैं।',
    'Customer price range': 'ग्राहक मूल्य सीमा', 'Typical customer price range': 'ग्राहक के लिए सामान्य मूल्य सीमा',
    'Where is your store?': 'आपका स्टोर कहाँ है?', 'Full name': 'पूरा नाम', 'Store or business name': 'स्टोर या व्यवसाय का नाम',
    '10-digit WhatsApp number': '10 अंकों का WhatsApp नंबर', '6-digit verification code': '6 अंकों का सत्यापन कोड',
    'Enter the code': 'कोड दर्ज करें', 'Password': 'पासवर्ड', 'At least 6 characters': 'कम से कम 6 अक्षर',
    'Use password instead': 'इसके बजाय पासवर्ड इस्तेमाल करें', 'Resend code': 'कोड फिर भेजें', 'Continue': 'जारी रखें',
    'Buy better for your store.': 'अपने स्टोर के लिए बेहतर खरीदें।', 'Welcome back.': 'वापसी पर स्वागत है।',
    'Your retailer profile is missing. Please contact support so we can reconnect it.': 'आपकी रिटेलर प्रोफ़ाइल नहीं मिली। सहायता के लिए संपर्क करें।',
    'We could not load your retailer profile. Check your connection and try again.': 'रिटेलर प्रोफ़ाइल लोड नहीं हुई। इंटरनेट जाँचकर फिर कोशिश करें।',
    'Your details could not be saved. Check your connection and try again.': 'जानकारी सेव नहीं हुई। इंटरनेट जाँचकर फिर कोशिश करें।',
    'Your retailer details are up to date.': 'आपके रिटेलर विवरण अपडेट हैं।', 'Retail business details': 'रिटेल व्यवसाय की जानकारी',
    'Save changes': 'बदलाव सेव करें', 'Cancel': 'रद्द करें', 'Edit': 'बदलें', 'Sign out': 'साइन आउट',
    'Profile unavailable': 'प्रोफ़ाइल उपलब्ध नहीं है', 'We could not find this retailer profile.': 'यह रिटेलर प्रोफ़ाइल नहीं मिली।',
    'ORDERS': 'ऑर्डर', 'REWARDS': 'रिवॉर्ड', 'SAVED': 'सेव किए गए', 'Orders': 'ऑर्डर', 'Rewards': 'रिवॉर्ड', 'Saved': 'सेव किए गए',
    'Loading your orders…': 'आपके ऑर्डर लोड हो रहे हैं…', 'Loading your saved styles…': 'सेव किए गए उत्पाद लोड हो रहे हैं…',
    'Your orders will appear here': 'आपके ऑर्डर यहाँ दिखेंगे', 'When you place a wholesale order, you can track its status here.': 'थोक ऑर्डर देने के बाद उसकी स्थिति यहाँ देख सकते हैं।',
    'Your shortlist is ready': 'आपकी पसंदीदा सूची तैयार है', 'Tap the heart on any footwear style to keep it here.': 'किसी उत्पाद को यहाँ सेव करने के लिए दिल वाले निशान पर टैप करें।',
    'Remove': 'हटाएँ', 'Export / share PDF bill': 'PDF बिल डाउनलोड / साझा करें', 'Preparing PDF…': 'PDF तैयार हो रहा है…',
    'Done': 'हो गया', 'Amount': 'राशि', 'Due now': 'अभी देय', 'Balance on delivery': 'डिलीवरी पर बाकी राशि',
    'Items': 'आइटम', 'Order summary': 'ऑर्डर सारांश', 'Payment': 'भुगतान', 'Delivery': 'डिलीवरी',
    'Delivery details will appear when your order is dispatched.': 'ऑर्डर भेजे जाने पर डिलीवरी की जानकारी यहाँ दिखेगी।',
    'Call delivery driver': 'डिलीवरी ड्राइवर को कॉल करें', 'Share order on WhatsApp': 'WhatsApp पर ऑर्डर साझा करें',
    'Payment receipt': 'भुगतान रसीद', 'Upload receipt': 'रसीद अपलोड करें', 'Receipt received for review.': 'रसीद समीक्षा के लिए मिल गई है।',
    'Image or PDF · up to 10 MB': 'इमेज या PDF · अधिकतम 10 MB', 'Bank transfer': 'बैंक ट्रांसफ़र',
    'Sign in to use your saved retailer details and place this order.': 'सेव की गई रिटेलर जानकारी और ऑर्डर के लिए साइन इन करें।',
    'Good styles start here.': 'अच्छे उत्पादों की शुरुआत यहाँ से।',
    'Final catalog prices are verified again before the order is saved.': 'ऑर्डर सेव करने से पहले कैटलॉग की कीमतें फिर जाँची जाएँगी।',
    'Browse the live wholesale catalog, choose a set and build your next order.': 'थोक कैटलॉग देखें, सेट चुनें और अपना अगला ऑर्डर बनाएँ।',
    'The next collection is on its way.': 'अगला कलेक्शन जल्द आ रहा है।',
    'New styles will appear here when the FootwearKart team adds them to the catalog.': 'FootwearKart टीम के कैटलॉग में जोड़ने पर नए उत्पाद यहाँ दिखेंगे।',
    'Save styles for your next order.': 'अगले ऑर्डर के लिए उत्पाद सेव करें।',
    'No loaded styles match those filters.': 'इन फ़िल्टर में कोई उत्पाद नहीं मिला।',
    'Try another search or clear the selected brand and category.': 'दूसरी खोज करें या चुना हुआ ब्रांड और श्रेणी हटाएँ।',
    'Catalog unavailable': 'कैटलॉग उपलब्ध नहीं है', 'Styles could not finish loading': 'उत्पाद लोड नहीं हो पाए',
    'Retailer favourites': 'रिटेलरों के पसंदीदा', 'The pairs retailers are ordering most': 'रिटेलर जिन जोड़ियों को सबसे ज़्यादा ऑर्डर कर रहे हैं',
    'Wholesale pricing and availability are live from the catalog.': 'थोक कीमतें और उपलब्धता लाइव कैटलॉग से हैं।',
    'The styles retailers are choosing this season.': 'इस सीज़न रिटेलरों की पसंद के उत्पाद।',
    'Add one set': 'एक सेट जोड़ें', 'Remove one set': 'एक सेट हटाएँ', 'Choose a set': 'सेट चुनें',
    'Sizes included in one set · 6 pairs': 'एक सेट में शामिल साइज़ · 6 जोड़ियाँ',
    'Sizes included in each set · 6 pairs': 'हर सेट में शामिल साइज़ · 6 जोड़ियाँ',
    '1 set = 6 pairs': '1 सेट = 6 जोड़ियाँ', '6 pairs': '6 जोड़ियाँ', 'per pair': 'प्रति जोड़ी',
    'FESTIVAL OF LIGHTS SALE IS LIVE': 'रोशनी का त्योहार सेल शुरू है',
    'GET UP TO 52% MARGIN AND GIFTS': '52% तक मार्जिन और उपहार पाएँ',
    'SALE STARTS 30TH OCTOBER': 'सेल 30 अक्टूबर से शुरू',
    'FESTIVAL OF': 'रोशनी का', 'LIGHTS': 'त्योहार', 'CHHATH PUJA  ·  DIWALI': 'छठ पूजा  ·  दिवाली',
    'SALE STARTS IN': 'सेल शुरू होने में', 'ONLY': 'केवल', 'DAY': 'दिन', 'DAYS': 'दिन', 'TO GO': 'बाकी',
  },
  {
    'New Arrivals': 'नए उत्पाद', 'Latest styles for your store': 'आपके स्टोर के लिए नए डिज़ाइन',
    'Search styles, brands, SKUs...': 'डिज़ाइन, ब्रांड, SKU खोजें...', 'Search styles, brands and SKUs': 'डिज़ाइन, ब्रांड और SKU खोजें',
    'Top Brands': 'टॉप ब्रांड', 'See All': 'सभी देखें', 'Trending Wholesale': 'लोकप्रिय थोक उत्पाद',
    'RETAILER FAVOURITES': 'रिटेलरों की पसंद', 'Browse new footwear arrivals': 'नए फुटवेयर देखें',
    'Browse': 'देखें',
  },
);

export function LanguageProvider({ children }: PropsWithChildren) {
  const [language, setLanguageState] = useState<AppLanguage>('en');
  useEffect(() => { void AsyncStorage.getItem(STORAGE_KEY).then((value) => { if (value === 'en' || value === 'hi') setLanguageState(value); }).catch(() => {}); }, []);
  const setLanguage = useCallback((next: AppLanguage) => {
    setLanguageState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);
  const translate = useCallback((value: string) => {
    if (language !== 'hi') return value;
    const trimmed = value.trim();
    const exact = hindi[trimmed];
    if (exact) return `${value.match(/^\s*/)?.[0] || ''}${exact}${value.match(/\s*$/)?.[0] || ''}`;
    const minPairs = trimmed.match(/^Minimum (\d+) pairs for this (?:set|size run)$/i);
    if (minPairs) return `इस सेट के लिए कम से कम ${minPairs[1]} जोड़ी`;
    const orderMinimum = trimmed.match(/^Minimum order · (\d+) pairs\. Each quantity step adds one set \((\d+) pairs\)\.$/);
    if (orderMinimum) return `कम से कम ${orderMinimum[1]} जोड़ियों का ऑर्डर · हर मात्रा चरण में ${orderMinimum[2]} जोड़ियों का एक सेट`;
    const selectedPairs = trimmed.match(/^(\d+) pairs selected$/);
    if (selectedPairs) return `${selectedPairs[1]} जोड़ियाँ चुनी गईं`;
    const deliveryRange = trimmed.match(/^Delivery in (\d+)[–-](\d+) days$/i);
    if (deliveryRange) return `${deliveryRange[1]}–${deliveryRange[2]} दिनों में डिलीवरी`;
    if (/^Delivery within 1 day$/i.test(trimmed)) return '1 दिन के भीतर डिलीवरी';
    const setPairs = trimmed.match(/^(\d+) set = (\d+) pairs$/);
    if (setPairs) return `${setPairs[1]} सेट = ${setPairs[2]} जोड़ियाँ`;
    const countdownDays = trimmed.match(/^ONLY (\d+) DAYS? TO GO$/);
    if (countdownDays) return `केवल ${countdownDays[1]} दिन बाकी`;
    const countdownHours = trimmed.match(/^LESS THAN A DAY TO GO$/);
    if (countdownHours) return 'एक दिन से भी कम बाकी';
    if (trimmed === '/ pair') return `${value.match(/^\s*/)?.[0] || ''}/ जोड़ी${value.match(/\s*$/)?.[0] || ''}`;
    return value;
  }, [language]);
  const value = useMemo(() => ({ language, setLanguage, translate }), [language, setLanguage, translate]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useLanguage must be used within LanguageProvider.');
  return value;
}
