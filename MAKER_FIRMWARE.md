# Trace maker workflow

1. Open the existing private first-charm request queue in Supabase and find the request. Review the image and approve it there when ready. Requests are not payments or reservations.
2. Open the request row's `design_preview_url` in a browser. A new tab with the whole URL, including its `#charm=` fragment, works. Under **Maker export**, choose **Download ESP32 sketch (.ino)**.
3. Open the sketch in Arduino IDE and select the ESP32 board from the ESP32 Arduino core. Install Adafruit GFX Library and Adafruit SSD1306. Arduino may ask you to put the sketch in a folder with the same base name.
4. Confirm your display is a 128×64 **I²C SSD1306**. Set the I²C address and SDA/SCL constants to match your hardware if your module does not use the defaults. Leave the switch disabled until the hardware pin is confirmed. Verify/compile before uploading.

The export embeds the submitted monochrome bitmap and motion choice, not the current draft or any email, note, or engraving metadata. Engraving is a separate physical step. The sketch starts with the saved art and does not need the website or an active serial connection once flashed. The motion approximates the browser preview. The queue stays private; anyone who obtains a copied design URL can see the design in its fragment, so share those links only with intended recipients. Downloads are initiated in your browser, not sent automatically or performed on a customer's computer.

References: [ESP32 Arduino I²C](https://docs.espressif.com/projects/arduino-esp32/en/latest/libraries/i2c.html), [Adafruit Arduino SSD1306 setup](https://learn.adafruit.com/monochrome-oled-breakouts/arduino-library-and-examples).
