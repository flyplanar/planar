require 'json'

package = JSON.parse(File.read(File.join(__dir__, '../package.json')))

Pod::Spec.new do |s|
  s.name           = 'PlanarSensors'
  s.version        = package['version']
  s.summary        = 'Native flight sensors for Planar'
  s.description    = s.summary
  s.license        = { :type => 'MIT' }
  s.author         = 'hugofnm'
  s.homepage       = 'https://github.com/hugofnm/planar'
  s.source         = { :git => 'https://github.com/hugofnm/planar.git' }
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
