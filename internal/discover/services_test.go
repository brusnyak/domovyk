package discover

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/cloudfront"
	cftypes "github.com/aws/aws-sdk-go-v2/service/cloudfront/types"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	ddbtypes "github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
	"github.com/aws/aws-sdk-go-v2/service/ec2"
	ec2types "github.com/aws/aws-sdk-go-v2/service/ec2/types"
	"github.com/aws/aws-sdk-go-v2/service/ecs"
	ecstypes "github.com/aws/aws-sdk-go-v2/service/ecs/types"
	elbv2 "github.com/aws/aws-sdk-go-v2/service/elasticloadbalancingv2"
	elbv2types "github.com/aws/aws-sdk-go-v2/service/elasticloadbalancingv2/types"
	"github.com/aws/aws-sdk-go-v2/service/route53"
	r53types "github.com/aws/aws-sdk-go-v2/service/route53/types"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/sns"
	snstypes "github.com/aws/aws-sdk-go-v2/service/sns/types"
	"github.com/aws/aws-sdk-go-v2/service/sqs"

	"github.com/brusnyak/domovyk/internal/inventory"
	"github.com/brusnyak/domovyk/internal/score"
)

var errBoom = errors.New("AccessDenied: not authorized")

func newInv() *inventory.Inventory { return inventory.NewInventory("eu-central-1") }

func requireCov(t *testing.T, inv *inventory.Inventory, key string, count int, complete bool) inventory.ServiceCoverage {
	t.Helper()
	cov, ok := inv.Manifest.Services[key]
	if !ok {
		t.Fatalf("manifest missing %s", key)
	}
	if !cov.Attempted || cov.Completed != complete || cov.ResourceCount != count {
		t.Fatalf("%s coverage = %+v, want completed=%v count=%d", key, cov, complete, count)
	}
	if complete && !cov.PaginationComplete {
		t.Fatalf("%s: pagination not complete", key)
	}
	if !complete && cov.FirstError == "" {
		t.Fatalf("%s: expected first_error", key)
	}
	return cov
}

// ---- VPC ----

func TestScanVPCSubnets(t *testing.T) {
	m := &mockEC2{subnets: []ec2.DescribeSubnetsOutput{
		{Subnets: []ec2types.Subnet{{
			SubnetId: aws.String("subnet-0a1"), SubnetArn: aws.String("arn:aws:ec2:eu-central-1:111122223333:subnet/subnet-0a1"),
			VpcId: aws.String("vpc-01"), CidrBlock: aws.String("10.0.1.0/24"), AvailabilityZone: aws.String("eu-central-1a"),
			State: ec2types.SubnetStateAvailable, MapPublicIpOnLaunch: aws.Bool(true),
			Tags: []ec2types.Tag{{Key: aws.String("Name"), Value: aws.String("public-a")}, {Key: aws.String("nilval")}},
		}}, NextToken: aws.String("p2")},
		{Subnets: []ec2types.Subnet{{SubnetId: aws.String("subnet-0b2")}}},
	}}
	inv := newInv()
	scanVPCSubnets(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyVPCSubnet, 2, true)
	r := inv.Resources[0]
	if r.Service != "vpc" || r.Type != "subnet" || r.State != "available" || r.Tags["Name"] != "public-a" ||
		r.Details["cidr_block"] != "10.0.1.0/24" || r.Details["map_public_ip"] != "true" || len(r.Tags) != 1 {
		t.Fatalf("unexpected subnet resource: %+v", r)
	}
	if inv.Resources[1].ID != "subnet-0b2" || inv.Resources[1].Details["cidr_block"] != "" {
		t.Fatalf("nil-safety: %+v", inv.Resources[1])
	}
}

func TestScanVPCSecurityGroups(t *testing.T) {
	m := &mockEC2{sgs: []ec2.DescribeSecurityGroupsOutput{{SecurityGroups: []ec2types.SecurityGroup{{
		GroupId: aws.String("sg-01"), GroupName: aws.String("web"), VpcId: aws.String("vpc-01"),
		SecurityGroupArn:    aws.String("arn:aws:ec2:eu-central-1:111122223333:security-group/sg-01"),
		IpPermissions:       []ec2types.IpPermission{{FromPort: aws.Int32(443)}, {FromPort: aws.Int32(80)}},
		IpPermissionsEgress: []ec2types.IpPermission{{IpProtocol: aws.String("-1")}},
	}}}}}
	inv := newInv()
	scanVPCSecurityGroups(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyVPCSecurityGroup, 1, true)
	r := inv.Resources[0]
	if r.Type != "security-group" || r.Details["ingress_rules"] != "2" || r.Details["egress_rules"] != "1" || r.Details["name"] != "web" {
		t.Fatalf("unexpected sg: %+v", r)
	}
}

func TestScanVPCErrors(t *testing.T) {
	inv := newInv()
	scanVPCSubnets(context.Background(), &mockEC2{err: errBoom}, "r", inv)
	scanVPCSecurityGroups(context.Background(), &mockEC2{err: errBoom}, "r", inv)
	requireCov(t, inv, KeyVPCSubnet, 0, false)
	requireCov(t, inv, KeyVPCSecurityGroup, 0, false)
}

// ---- ELBv2 ----

type mockELBv2 struct {
	pages []elbv2.DescribeLoadBalancersOutput
	err   error
}

func (m *mockELBv2) DescribeLoadBalancers(ctx context.Context, p *elbv2.DescribeLoadBalancersInput, o ...func(*elbv2.Options)) (*elbv2.DescribeLoadBalancersOutput, error) {
	if m.err != nil {
		return nil, m.err
	}
	if len(m.pages) == 0 {
		return &elbv2.DescribeLoadBalancersOutput{}, nil
	}
	out := m.pages[0]
	m.pages = m.pages[1:]
	return &out, nil
}

func TestScanELBv2(t *testing.T) {
	m := &mockELBv2{pages: []elbv2.DescribeLoadBalancersOutput{
		{LoadBalancers: []elbv2types.LoadBalancer{{
			LoadBalancerName: aws.String("web-alb"), LoadBalancerArn: aws.String("arn:aws:elasticloadbalancing:eu-central-1:111122223333:loadbalancer/app/web-alb/50dc6c495c0c9188"),
			Type: elbv2types.LoadBalancerTypeEnumApplication, Scheme: elbv2types.LoadBalancerSchemeEnumInternetFacing,
			DNSName: aws.String("web-alb-1.eu-central-1.elb.amazonaws.com"), VpcId: aws.String("vpc-01"),
			State: &elbv2types.LoadBalancerState{Code: elbv2types.LoadBalancerStateEnumActive},
		}}, NextMarker: aws.String("m2")},
		{LoadBalancers: []elbv2types.LoadBalancer{{LoadBalancerName: aws.String("internal-nlb"), Type: elbv2types.LoadBalancerTypeEnumNetwork}}},
	}}
	inv := newInv()
	scanELBv2LoadBalancers(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyELBv2LoadBalancer, 2, true)
	if r := inv.Resources[0]; r.Service != "elbv2" || r.State != "active" || r.Details["lb_type"] != "application" || r.Details["scheme"] != "internet-facing" {
		t.Fatalf("unexpected lb: %+v", r)
	}
	if inv.Resources[1].State != "" {
		t.Fatalf("nil state must be empty: %+v", inv.Resources[1])
	}
	inv = newInv()
	scanELBv2LoadBalancers(context.Background(), &mockELBv2{err: errBoom}, "r", inv)
	requireCov(t, inv, KeyELBv2LoadBalancer, 0, false)
}

// ---- Route53 ----

type mockRoute53 struct {
	pages []route53.ListHostedZonesOutput
	err   error
}

func (m *mockRoute53) ListHostedZones(ctx context.Context, p *route53.ListHostedZonesInput, o ...func(*route53.Options)) (*route53.ListHostedZonesOutput, error) {
	if m.err != nil {
		return nil, m.err
	}
	if len(m.pages) == 0 {
		return &route53.ListHostedZonesOutput{}, nil
	}
	out := m.pages[0]
	m.pages = m.pages[1:]
	return &out, nil
}

func TestScanRoute53(t *testing.T) {
	m := &mockRoute53{pages: []route53.ListHostedZonesOutput{
		{HostedZones: []r53types.HostedZone{{
			Id: aws.String("/hostedzone/Z0123456789ABC"), Name: aws.String("example.com."),
			Config: &r53types.HostedZoneConfig{PrivateZone: false}, ResourceRecordSetCount: aws.Int64(12),
		}}, IsTruncated: true, NextMarker: aws.String("Z2")},
		{HostedZones: []r53types.HostedZone{{
			Id: aws.String("/hostedzone/Z2"), Name: aws.String("corp.internal."), Config: &r53types.HostedZoneConfig{PrivateZone: true},
		}}},
	}}
	inv := newInv()
	scanRoute53Zones(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyRoute53HostedZone, 2, true)
	if r := inv.Resources[0]; r.ID != "Z0123456789ABC" || r.Details["name"] != "example.com." || r.Details["record_count"] != "12" || r.Details["private_zone"] != "false" {
		t.Fatalf("unexpected zone: %+v", r)
	}
	if inv.Resources[1].Details["private_zone"] != "true" {
		t.Fatalf("private zone not flagged: %+v", inv.Resources[1])
	}
	inv = newInv()
	scanRoute53Zones(context.Background(), &mockRoute53{err: errBoom}, "r", inv)
	requireCov(t, inv, KeyRoute53HostedZone, 0, false)
}

// ---- CloudFront ----

type mockCF struct {
	pages []cloudfront.ListDistributionsOutput
	err   error
}

func (m *mockCF) ListDistributions(ctx context.Context, p *cloudfront.ListDistributionsInput, o ...func(*cloudfront.Options)) (*cloudfront.ListDistributionsOutput, error) {
	if m.err != nil {
		return nil, m.err
	}
	if len(m.pages) == 0 {
		return &cloudfront.ListDistributionsOutput{}, nil // DistributionList nil
	}
	out := m.pages[0]
	m.pages = m.pages[1:]
	return &out, nil
}

func TestScanCloudFront(t *testing.T) {
	m := &mockCF{pages: []cloudfront.ListDistributionsOutput{
		{DistributionList: &cftypes.DistributionList{IsTruncated: aws.Bool(true), NextMarker: aws.String("E2"), Items: []cftypes.DistributionSummary{{
			Id: aws.String("E1ABCDEF"), ARN: aws.String("arn:aws:cloudfront::111122223333:distribution/E1ABCDEF"),
			DomainName: aws.String("d111111abcdef8.cloudfront.net"), Status: aws.String("Deployed"), Enabled: aws.Bool(true),
			Aliases: &cftypes.Aliases{Items: []string{"www.example.com", "example.com"}}, PriceClass: cftypes.PriceClassPriceClass100,
		}}}},
		{DistributionList: &cftypes.DistributionList{IsTruncated: aws.Bool(false), Items: []cftypes.DistributionSummary{{Id: aws.String("E2")}}}},
	}}
	inv := newInv()
	scanCloudFrontDistributions(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyCloudFrontDistribution, 2, true)
	if r := inv.Resources[0]; r.Region != "global" || r.State != "Deployed" || r.Details["aliases"] != "2" || r.Details["enabled"] != "true" || r.Details["price_class"] != "PriceClass_100" {
		t.Fatalf("unexpected distribution: %+v", r)
	}
	// empty account: nil DistributionList must not panic
	inv = newInv()
	scanCloudFrontDistributions(context.Background(), &mockCF{}, "r", inv)
	requireCov(t, inv, KeyCloudFrontDistribution, 0, true)
	inv = newInv()
	scanCloudFrontDistributions(context.Background(), &mockCF{err: errBoom}, "r", inv)
	requireCov(t, inv, KeyCloudFrontDistribution, 0, false)
}

// ---- SQS ----

type mockSQS struct {
	pages   []sqs.ListQueuesOutput
	attrs   map[string]map[string]string
	err     error
	attrErr error
}

func (m *mockSQS) ListQueues(ctx context.Context, p *sqs.ListQueuesInput, o ...func(*sqs.Options)) (*sqs.ListQueuesOutput, error) {
	if m.err != nil {
		return nil, m.err
	}
	if len(m.pages) == 0 {
		return &sqs.ListQueuesOutput{}, nil
	}
	out := m.pages[0]
	m.pages = m.pages[1:]
	return &out, nil
}

func (m *mockSQS) GetQueueAttributes(ctx context.Context, p *sqs.GetQueueAttributesInput, o ...func(*sqs.Options)) (*sqs.GetQueueAttributesOutput, error) {
	if m.attrErr != nil {
		return nil, m.attrErr
	}
	return &sqs.GetQueueAttributesOutput{Attributes: m.attrs[*p.QueueUrl]}, nil
}

func TestScanSQS(t *testing.T) {
	u1 := "https://sqs.eu-central-1.amazonaws.com/111122223333/orders"
	u2 := "https://sqs.eu-central-1.amazonaws.com/111122223333/events.fifo"
	m := &mockSQS{
		pages: []sqs.ListQueuesOutput{{QueueUrls: []string{u1}, NextToken: aws.String("t2")}, {QueueUrls: []string{u2}}},
		attrs: map[string]map[string]string{u1: {"QueueArn": "arn:aws:sqs:eu-central-1:111122223333:orders", "ApproximateNumberOfMessages": "7", "VisibilityTimeout": "30"}},
	}
	inv := newInv()
	scanSQSQueues(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeySQSQueue, 2, true)
	if r := inv.Resources[0]; r.ID != "orders" || r.Arn != "arn:aws:sqs:eu-central-1:111122223333:orders" || r.Details["approx_messages"] != "7" || r.Details["fifo"] != "false" {
		t.Fatalf("unexpected queue: %+v", r)
	}
	if r := inv.Resources[1]; r.ID != "events.fifo" || r.Details["fifo"] != "true" {
		t.Fatalf("unexpected fifo queue: %+v", r)
	}
	// denied attributes keep the queue listed
	inv = newInv()
	scanSQSQueues(context.Background(), &mockSQS{pages: []sqs.ListQueuesOutput{{QueueUrls: []string{u1}}}, attrErr: errBoom}, "r", inv)
	requireCov(t, inv, KeySQSQueue, 1, true)
	inv = newInv()
	scanSQSQueues(context.Background(), &mockSQS{err: errBoom}, "r", inv)
	requireCov(t, inv, KeySQSQueue, 0, false)
}

// ---- SNS ----

type mockSNS struct {
	pages []sns.ListTopicsOutput
	err   error
}

func (m *mockSNS) ListTopics(ctx context.Context, p *sns.ListTopicsInput, o ...func(*sns.Options)) (*sns.ListTopicsOutput, error) {
	if m.err != nil {
		return nil, m.err
	}
	if len(m.pages) == 0 {
		return &sns.ListTopicsOutput{}, nil
	}
	out := m.pages[0]
	m.pages = m.pages[1:]
	return &out, nil
}

func TestScanSNS(t *testing.T) {
	m := &mockSNS{pages: []sns.ListTopicsOutput{
		{Topics: []snstypes.Topic{{TopicArn: aws.String("arn:aws:sns:eu-central-1:111122223333:alerts")}}, NextToken: aws.String("t2")},
		{Topics: []snstypes.Topic{{TopicArn: aws.String("arn:aws:sns:eu-central-1:111122223333:orders.fifo")}, {}}},
	}}
	inv := newInv()
	scanSNSTopics(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeySNSTopic, 3, true)
	if r := inv.Resources[0]; r.ID != "alerts" || r.Details["fifo"] != "false" || r.Service != "sns" {
		t.Fatalf("unexpected topic: %+v", r)
	}
	if r := inv.Resources[1]; r.ID != "orders.fifo" || r.Details["fifo"] != "true" {
		t.Fatalf("unexpected fifo topic: %+v", r)
	}
	inv = newInv()
	scanSNSTopics(context.Background(), &mockSNS{err: errBoom}, "r", inv)
	requireCov(t, inv, KeySNSTopic, 0, false)
}

// ---- DynamoDB ----

type mockDDB struct {
	pages   []dynamodb.ListTablesOutput
	tables  map[string]*ddbtypes.TableDescription
	err     error
	descErr error
}

func (m *mockDDB) ListTables(ctx context.Context, p *dynamodb.ListTablesInput, o ...func(*dynamodb.Options)) (*dynamodb.ListTablesOutput, error) {
	if m.err != nil {
		return nil, m.err
	}
	if len(m.pages) == 0 {
		return &dynamodb.ListTablesOutput{}, nil
	}
	out := m.pages[0]
	m.pages = m.pages[1:]
	return &out, nil
}

func (m *mockDDB) DescribeTable(ctx context.Context, p *dynamodb.DescribeTableInput, o ...func(*dynamodb.Options)) (*dynamodb.DescribeTableOutput, error) {
	if m.descErr != nil {
		return nil, m.descErr
	}
	return &dynamodb.DescribeTableOutput{Table: m.tables[*p.TableName]}, nil
}

func TestScanDynamoDB(t *testing.T) {
	m := &mockDDB{
		pages: []dynamodb.ListTablesOutput{
			{TableNames: []string{"users"}, LastEvaluatedTableName: aws.String("users")},
			{TableNames: []string{"sessions"}},
		},
		tables: map[string]*ddbtypes.TableDescription{
			"users": {
				TableStatus: ddbtypes.TableStatusActive, TableArn: aws.String("arn:aws:dynamodb:eu-central-1:111122223333:table/users"),
				ItemCount: aws.Int64(1500), TableSizeBytes: aws.Int64(204800),
				BillingModeSummary:     &ddbtypes.BillingModeSummary{BillingMode: ddbtypes.BillingModePayPerRequest},
				GlobalSecondaryIndexes: []ddbtypes.GlobalSecondaryIndexDescription{{IndexName: aws.String("by-email")}},
				StreamSpecification:    &ddbtypes.StreamSpecification{StreamEnabled: aws.Bool(true)},
			},
			"sessions": nil,
		},
	}
	inv := newInv()
	scanDynamoDBTables(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyDynamoDBTable, 2, true)
	r := inv.Resources[0]
	if r.State != "ACTIVE" || r.Details["item_count"] != "1500" || r.Details["billing_mode"] != "PAY_PER_REQUEST" ||
		r.Details["global_secondary_indexes"] != "1" || r.Details["stream_enabled"] != "true" {
		t.Fatalf("unexpected table: %+v", r)
	}
	if inv.Resources[1].ID != "sessions" || inv.Resources[1].State != "active" {
		t.Fatalf("nil description must stay listed: %+v", inv.Resources[1])
	}
	inv = newInv()
	scanDynamoDBTables(context.Background(), &mockDDB{pages: []dynamodb.ListTablesOutput{{TableNames: []string{"t"}}}, descErr: errBoom}, "r", inv)
	requireCov(t, inv, KeyDynamoDBTable, 1, true)
	inv = newInv()
	scanDynamoDBTables(context.Background(), &mockDDB{err: errBoom}, "r", inv)
	requireCov(t, inv, KeyDynamoDBTable, 0, false)
}

// ---- ECS ----

type mockECS struct {
	clusterPages []ecs.ListClustersOutput
	clusters     map[string]ecstypes.Cluster
	services     map[string][]string // cluster arn -> service arns
	svcDetail    map[string]ecstypes.Service
	listErr      error
	svcErr       error
	descCalls    int
}

func (m *mockECS) ListClusters(ctx context.Context, p *ecs.ListClustersInput, o ...func(*ecs.Options)) (*ecs.ListClustersOutput, error) {
	if m.listErr != nil {
		return nil, m.listErr
	}
	if len(m.clusterPages) == 0 {
		return &ecs.ListClustersOutput{}, nil
	}
	// Serve pages without consuming so scanECSClusters and scanECSServices both see them.
	idx := 0
	if p.NextToken != nil {
		idx = 1
	}
	if idx >= len(m.clusterPages) {
		return &ecs.ListClustersOutput{}, nil
	}
	return &m.clusterPages[idx], nil
}

func (m *mockECS) DescribeClusters(ctx context.Context, p *ecs.DescribeClustersInput, o ...func(*ecs.Options)) (*ecs.DescribeClustersOutput, error) {
	out := &ecs.DescribeClustersOutput{}
	for _, a := range p.Clusters {
		out.Clusters = append(out.Clusters, m.clusters[a])
	}
	return out, nil
}

func (m *mockECS) ListServices(ctx context.Context, p *ecs.ListServicesInput, o ...func(*ecs.Options)) (*ecs.ListServicesOutput, error) {
	if m.svcErr != nil {
		return nil, m.svcErr
	}
	return &ecs.ListServicesOutput{ServiceArns: m.services[*p.Cluster]}, nil
}

func (m *mockECS) DescribeServices(ctx context.Context, p *ecs.DescribeServicesInput, o ...func(*ecs.Options)) (*ecs.DescribeServicesOutput, error) {
	m.descCalls++
	if len(p.Services) > 10 {
		return nil, errors.New("InvalidParameterException: too many services")
	}
	out := &ecs.DescribeServicesOutput{}
	for _, a := range p.Services {
		out.Services = append(out.Services, m.svcDetail[a])
	}
	return out, nil
}

func newMockECS() *mockECS {
	c1 := "arn:aws:ecs:eu-central-1:111122223333:cluster/prod"
	c2 := "arn:aws:ecs:eu-central-1:111122223333:cluster/staging"
	m := &mockECS{
		clusterPages: []ecs.ListClustersOutput{{ClusterArns: []string{c1}, NextToken: aws.String("t2")}, {ClusterArns: []string{c2}}},
		clusters: map[string]ecstypes.Cluster{
			c1: {ClusterName: aws.String("prod"), ClusterArn: aws.String(c1), Status: aws.String("ACTIVE"), RunningTasksCount: 4, ActiveServicesCount: 12},
			c2: {ClusterName: aws.String("staging"), ClusterArn: aws.String(c2), Status: aws.String("ACTIVE")},
		},
		services:  map[string][]string{c1: nil},
		svcDetail: map[string]ecstypes.Service{},
	}
	// 12 services in prod forces two DescribeServices batches (limit 10).
	for i := 0; i < 12; i++ {
		arn := "arn:aws:ecs:eu-central-1:111122223333:service/prod/svc-" + string(rune('a'+i))
		m.services[c1] = append(m.services[c1], arn)
		m.svcDetail[arn] = ecstypes.Service{
			ServiceName: aws.String("svc-" + string(rune('a'+i))), ServiceArn: aws.String(arn), ClusterArn: aws.String(c1),
			Status: aws.String("ACTIVE"), LaunchType: ecstypes.LaunchTypeFargate, DesiredCount: 2, RunningCount: 2,
			TaskDefinition: aws.String("arn:aws:ecs:eu-central-1:111122223333:task-definition/web:7"),
		}
	}
	return m
}

func TestScanECS(t *testing.T) {
	m := newMockECS()
	inv := newInv()
	scanECSClusters(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyECSCluster, 2, true)
	if r := inv.Resources[0]; r.Service != "ecs" || r.Type != "cluster" || r.ID != "prod" || r.Details["running_tasks"] != "4" || r.Details["active_services"] != "12" {
		t.Fatalf("unexpected cluster: %+v", r)
	}
	inv = newInv()
	scanECSServices(context.Background(), m, "eu-central-1", inv)
	requireCov(t, inv, KeyECSService, 12, true)
	if m.descCalls != 2 {
		t.Fatalf("DescribeServices calls = %d, want 2 batches", m.descCalls)
	}
	if r := inv.Resources[0]; r.Type != "service" || r.Details["launch_type"] != "FARGATE" || r.Details["desired_count"] != "2" {
		t.Fatalf("unexpected service: %+v", r)
	}
}

func TestScanECSErrors(t *testing.T) {
	inv := newInv()
	scanECSClusters(context.Background(), &mockECS{listErr: errBoom}, "r", inv)
	scanECSServices(context.Background(), &mockECS{listErr: errBoom}, "r", inv)
	requireCov(t, inv, KeyECSCluster, 0, false)
	requireCov(t, inv, KeyECSService, 0, false)

	m := newMockECS()
	m.svcErr = errBoom
	inv = newInv()
	scanECSServices(context.Background(), m, "r", inv)
	requireCov(t, inv, KeyECSService, 0, false)
}

// ---- map coverage ----

// emptyClients returns doubles that report no resources, so scanAll exercises
// every scanner and records every manifest key.
func emptyClients() clients {
	return clients{
		ec2: &mockEC2{}, rds: &mockRDS{}, s3: &mockS3{buckets: &s3.ListBucketsOutput{}}, eks: &mockEKS{}, lambda: &mockLambda{}, iam: &mockIAM{},
		elbv2: &mockELBv2{}, route53: &mockRoute53{}, cloudfront: &mockCF{}, sqs: &mockSQS{}, sns: &mockSNS{}, dynamodb: &mockDDB{}, ecs: &mockECS{},
	}
}

func TestEveryServiceTypeHasMapRow(t *testing.T) {
	inv := newInv()
	scanAll(context.Background(), emptyClients(), "eu-central-1", inv)

	rows, err := score.LoadMapping(filepath.Join("..", "..", "map", "domovyk-map.yaml"))
	if err != nil {
		t.Fatalf("load mapping: %v", err)
	}
	byID := map[string]score.MappingRow{}
	for _, r := range rows {
		byID[r.ID] = r
	}
	if len(inv.Manifest.Services) == 0 {
		t.Fatal("scanAll recorded no services")
	}
	for key, cov := range inv.Manifest.Services {
		if !cov.Completed {
			t.Errorf("%s did not complete against an empty double: %s", key, cov.FirstError)
		}
		id, ok := ServiceRowIDs[key]
		if !ok {
			t.Errorf("discovered service type %q is not listed in ServiceRowIDs", key)
			continue
		}
		row, ok := byID[id]
		if !ok {
			t.Errorf("discovered service type %q has no map row %q in map/domovyk-map.yaml", key, id)
			continue
		}
		if row.CheckedOn == "" || row.Status == "" {
			t.Errorf("map row %q needs checked_on and status", id)
		}
	}
	for key := range ServiceRowIDs {
		if _, ok := inv.Manifest.Services[key]; !ok {
			t.Errorf("ServiceRowIDs lists %q but no scanner produced it", key)
		}
	}
	if _, err := os.Stat(filepath.Join("..", "..", "map", "domovyk-map.yaml")); err != nil {
		t.Fatal(err)
	}
}

// Every resource a scanner emits must score against its own row, not "unmapped".
func TestScoredResourcesMatchTheirRow(t *testing.T) {
	rows, err := score.LoadMapping(filepath.Join("..", "..", "map", "domovyk-map.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	inv := newInv()
	ctx := context.Background()
	scanVPCSubnets(ctx, &mockEC2{subnets: []ec2.DescribeSubnetsOutput{{Subnets: []ec2types.Subnet{{SubnetId: aws.String("s")}}}}}, "r", inv)
	scanVPCSecurityGroups(ctx, &mockEC2{sgs: []ec2.DescribeSecurityGroupsOutput{{SecurityGroups: []ec2types.SecurityGroup{{GroupId: aws.String("g")}}}}}, "r", inv)
	scanELBv2LoadBalancers(ctx, &mockELBv2{pages: []elbv2.DescribeLoadBalancersOutput{{LoadBalancers: []elbv2types.LoadBalancer{{LoadBalancerName: aws.String("l")}}}}}, "r", inv)
	scanRoute53Zones(ctx, &mockRoute53{pages: []route53.ListHostedZonesOutput{{HostedZones: []r53types.HostedZone{{Id: aws.String("/hostedzone/Z")}}}}}, "r", inv)
	scanSNSTopics(ctx, &mockSNS{pages: []sns.ListTopicsOutput{{Topics: []snstypes.Topic{{TopicArn: aws.String("arn:aws:sns:r:1:t")}}}}}, "r", inv)
	scanDynamoDBTables(ctx, &mockDDB{pages: []dynamodb.ListTablesOutput{{TableNames: []string{"t"}}}, descErr: errBoom}, "r", inv)
	m := newMockECS()
	scanECSClusters(ctx, m, "r", inv)
	scanECSServices(ctx, m, "r", inv)

	want := map[string]string{
		"vpc/subnet": "aws-vpc-subnet", "vpc/security-group": "aws-vpc-security-group", "elbv2/load-balancer": "aws-elbv2-load-balancer",
		"route53/hosted-zone": "aws-route53-hosted-zone", "sns/topic": "aws-sns-topic", "dynamodb/table": "aws-dynamodb-table",
		"ecs/cluster": "aws-ecs-cluster", "ecs/service": "aws-ecs-service",
	}
	results, _ := score.Score(inv, rows)
	seen := map[string]bool{}
	for _, r := range results {
		k := r.Service + "/" + r.Type
		if w, ok := want[k]; ok {
			seen[k] = true
			if r.Source != w {
				t.Errorf("%s scored via %q, want %q", k, r.Source, w)
			}
		}
	}
	for k := range want {
		if !seen[k] {
			t.Errorf("no scored result for %s", k)
		}
	}
}
