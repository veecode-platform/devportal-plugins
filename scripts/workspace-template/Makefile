PLUGIN_DIR ?= plugins/{{plugin_path}}

.PHONY: build build-dynamic clean

build:
	yarn tsc:full
	yarn build:all

build-dynamic: build
	cd $(PLUGIN_DIR) && YARN_ENABLE_IMMUTABLE_INSTALLS=false yarn export-dynamic

clean:
	yarn clean
	rm -rf dist-types dist-dynamic
