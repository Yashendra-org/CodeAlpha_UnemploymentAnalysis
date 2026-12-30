.PHONY: install inspect analyze train test clean migrate

PYTHON ?= python3

install:
	$(PYTHON) -m pip install -r requirements.txt

inspect:
	$(PYTHON) main.py --inspect-only data/raw/*.csv

analyze:
	$(PYTHON) main.py data/raw/*.csv

train:
	$(PYTHON) ml_src/train.py --config config.yaml

test:
	$(PYTHON) -m pytest

migrate:
	$(PYTHON) manage.py migrate

clean:
	rm -rf data/interim/* data/processed/* reports/figures/*.png
