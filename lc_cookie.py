import os
import traceback
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
import time
import pyotp
import json
import shutil

chrome_driver_path = shutil.which("chromedriver")


GITHUB_EMAIL = os.environ["ALFA_GITHUB_EMAIL"]
GITHUB_PASSWORD = os.environ["ALFA_GITHUB_PASSWORD"]
SECRET = os.environ["ALFA_TOTP_SECRET"]
totp = pyotp.TOTP(SECRET)

options = Options()
options.add_argument("--headless=new")
options.add_argument("--disable-gpu")
options.add_argument("--window-size=1920,1080")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--no-sandbox")
options.add_argument("--disable-blink-features=AutomationControlled")
options.add_argument(
    "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/113.0.0.0 Safari/537.36"
)


# chrome_driver_path = (
#     r"C:\Users\rakib\Documents\code\PythonTests\chromedriver-win64\chromedriver.exe"
# )
driver = webdriver.Chrome(service=Service(chrome_driver_path), options=options)

try:
    driver.get("https://leetcode.com/accounts/login/")
    wait = WebDriverWait(driver, 10)
    wait.until(EC.invisibility_of_element_located((By.ID, "initial-loading")))

    github_login = wait.until(
        EC.element_to_be_clickable((By.CSS_SELECTOR, "a[href*='github/login']"))
    )
    github_login.click()
    print("Navigated to GitHub login...")

    time.sleep(2)

    driver.find_element(By.ID, "login_field").send_keys(GITHUB_EMAIL)
    driver.find_element(By.ID, "password").send_keys(GITHUB_PASSWORD)
    driver.find_element(By.NAME, "commit").click()
    print("Submitted GitHub login form...")

    time.sleep(2)
    if "two-factor" in driver.current_url:
        print("2FA required. Entering placeholder OTP...")
        try:
            otp_input = driver.find_element(By.ID, "app_totp")
            otp_input.send_keys(totp.now())

            # submit_btn = driver.find_element(
            #     By.XPATH, "//button[contains(text(), 'Verify')]"
            # )
            # submit_btn.click()

        except Exception as e:
            print("Error during OTP step:", e)
    else:
        print("No 2FA required.")

    while "github.com" in driver.current_url:
        time.sleep(1)

    print("Login complete. Current URL:", driver.current_url)
    relevant = {}
    cookies = driver.get_cookies()
    for cookie in driver.get_cookies():
        if cookie["name"] in ("LEETCODE_SESSION", "csrftoken"):
            relevant[cookie["name"]] = cookie["value"]
    with open(".data/leetcode_cookies.json", "w") as f:
        json.dump(relevant, f)

except Exception as e:
    traceback.print_exc()

finally:
    print("Done. Exiting...")
    driver.quit()
